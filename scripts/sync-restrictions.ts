import console from "node:console";
import fs from "node:fs";
import process from "node:process";
import Mux from "@mux/ts";
import { dump, load } from "js-yaml";
import { z } from "zod";

export const AccountMuxConfigSchema = z.object({
  token_id: z.string().min(1, "token_id is required"),
  token_secret: z.string().min(1, "token_secret is required"),
  signing_key_id: z.string().min(1, "signing_key_id is required"),
  private_key: z.string().min(1, "private_key is required"),
});

export type AccountMuxConfig = z.infer<typeof AccountMuxConfigSchema>;

export const AccountPlaybackRestrictionConfigSchema = z.object({
  id: z.string().optional(),
  allow_no_referrer: z.boolean().optional(),
  allowed_domains: z
    .array(z.string().min(1))
    .min(1, "allowed_domains must contain at least one domain"),
});

export type AccountPlaybackRestrictionConfig = z.infer<
  typeof AccountPlaybackRestrictionConfigSchema
>;

export const AccountYamlConfigSchema = z.object({
  account_name: z.string().min(1, "Missing account_name"),
  mux: AccountMuxConfigSchema,
  playback_restriction: AccountPlaybackRestrictionConfigSchema,
});

export type AccountYamlConfig = z.infer<typeof AccountYamlConfigSchema>;

/**
 * Extracts configuration path value from argument and next token.
 */
export function extractArgValue(arg: string, nextArg?: string): string | undefined {
  if (arg.startsWith("--config=")) {
    return arg.slice("--config=".length);
  }
  if (arg === "--config") {
    return nextArg;
  }
  return undefined;
}

/**
 * Parses the CLI arguments to extract the configuration file path.
 */
export function parseCliArgs(argv: readonly string[]): string {
  const DEFAULT_CONFIG_PATH = "config.example.yaml";
  for (const [index, currentArg] of argv.entries()) {
    const val = extractArgValue(currentArg, argv[index + 1]);
    if (val) {
      return val;
    }
  }
  return DEFAULT_CONFIG_PATH;
}

/**
 * Checks if all required Mux credential properties are populated.
 */
export function hasAllCredentials(candidate: unknown): boolean {
  return AccountMuxConfigSchema.safeParse(candidate).success;
}

/**
 * Validates Mux credentials within the account configuration.
 */
export function validateMuxCredentials(mux: unknown): AccountMuxConfig {
  if (!mux || typeof mux !== "object") {
    throw new Error("Missing required Mux credentials");
  }
  const parsed = AccountMuxConfigSchema.safeParse(mux);
  if (!parsed.success) {
    throw new Error("Missing required Mux credentials");
  }
  return parsed.data;
}

/**
 * Validates domain list type and minimum length.
 */
export function hasValidDomains(domains: unknown): domains is readonly string[] {
  return Array.isArray(domains) && domains.length > 0;
}

/**
 * Normalizes playback restriction values into typed configuration.
 */
export function buildRestrictionConfig(
  candidate: Partial<AccountPlaybackRestrictionConfig>,
  domains: readonly string[],
): AccountPlaybackRestrictionConfig {
  const allowNoReferrer = candidate.allow_no_referrer === true;
  const restrictionId = candidate.id ?? "";
  return AccountPlaybackRestrictionConfigSchema.parse({
    id: restrictionId,
    allow_no_referrer: allowNoReferrer,
    allowed_domains: domains,
  });
}

function isObjectRecord(val: unknown): val is Record<string, unknown> {
  return typeof val === "object" && val !== null;
}

/**
 * Extracts error message from playback restriction validation errors.
 */
export function extractRestrictionErrorMessage(error: z.ZodError): string {
  const issue = error.issues[0];
  return issue ? issue.message : "Invalid playback restriction configuration";
}

/**
 * Resolves appropriate error message from account configuration validation errors.
 */
export function resolveConfigErrorMessage(error: z.ZodError): string {
  const issue = error.issues[0];
  if (issue?.path[0] === "account_name") {
    return "Missing account_name";
  }
  return issue ? issue.message : "Invalid configuration";
}

/**
 * Validates playback restriction parameters within the account configuration.
 */
export function validatePlaybackRestriction(
  restriction: unknown,
): AccountPlaybackRestrictionConfig {
  if (!isObjectRecord(restriction)) {
    throw new Error("Missing playback_restriction configuration");
  }
  const parsed = AccountPlaybackRestrictionConfigSchema.safeParse(restriction);
  if (!parsed.success) {
    throw new Error(extractRestrictionErrorMessage(parsed.error));
  }
  return parsed.data;
}

/**
 * Validates complete account YAML configuration structure.
 */
export function validateConfig(config: unknown): AccountYamlConfig {
  if (!isObjectRecord(config)) {
    throw new Error("Invalid configuration");
  }

  const parsed = AccountYamlConfigSchema.safeParse(config);
  if (!parsed.success) {
    throw new Error(resolveConfigErrorMessage(parsed.error));
  }

  return parsed.data;
}

/**
 * Reads and parses YAML configuration file from disk.
 */
export function loadYamlConfig(filePath: string): AccountYamlConfig {
  const content = fs.readFileSync(filePath, "utf8");
  const parsed = load(content);
  return validateConfig(parsed);
}

/**
 * Creates or updates Mux playback restriction with allowed referrer domains.
 */
export async function syncRestrictionWithMux(
  client: Mux,
  restriction: AccountPlaybackRestrictionConfig,
): Promise<{ readonly id: string; readonly isNew: boolean }> {
  const referrer = {
    allowed_domains: [...restriction.allowed_domains],
    allow_no_referrer: restriction.allow_no_referrer ?? false,
  };
  if (!restriction.id) {
    const created = await client.video.playbackRestrictions.create({
      referrer,
      user_agent: {},
    });
    return { id: created.id, isNew: true };
  }
  await client.video.playbackRestrictions.updateReferrer(restriction.id, referrer);
  return { id: restriction.id, isNew: false };
}

/**
 * Writes the generated restriction ID back to the local YAML configuration.
 */
export function updateYamlConfig(filePath: string, config: AccountYamlConfig, newId: string): void {
  const content = fs.readFileSync(filePath, "utf8");
  const restrictionIdRegex =
    /(playback_restriction:\s*\n(?:[^\n]*\n)*?\s*id:\s*)(".*?"|'.*?'|[^\r\n]*)/;
  if (restrictionIdRegex.test(content)) {
    const updatedContent = content.replace(
      restrictionIdRegex,
      (_match, prefix) => `${prefix}"${newId}"`,
    );
    fs.writeFileSync(filePath, updatedContent, "utf8");
    return;
  }
  const updated: AccountYamlConfig = {
    ...config,
    playback_restriction: {
      ...config.playback_restriction,
      id: newId,
    },
  };
  fs.writeFileSync(filePath, dump(updated), "utf8");
}

/**
 * Formats Cloudflare Worker environment variables for display.
 */
export function formatCloudflareEnv(config: AccountYamlConfig, restrictionId: string): string {
  return [
    `Cloudflare Worker Configuration for [${config.account_name}]:`,
    `  MUX_SIGNING_KEY_ID: ${config.mux.signing_key_id}`,
    `  MUX_PLAYBACK_RESTRICTION_ID: ${restrictionId}`,
    `  MUX_PRIVATE_KEY: ${config.mux.private_key}`,
  ].join("\n");
}

/**
 * Factory function creating a Mux client instance from account credentials.
 */
export function createMuxClient(credentials: AccountMuxConfig): Mux {
  return new Mux({
    tokenId: credentials.token_id,
    tokenSecret: credentials.token_secret,
  });
}

/**
 * Orchestrates the full synchronization flow for a configuration file.
 */
export async function runSync(
  configPath: string,
  client: Mux,
): Promise<{ readonly id: string; readonly isNew: boolean }> {
  const config = loadYamlConfig(configPath);
  const result = await syncRestrictionWithMux(client, config.playback_restriction);
  if (result.isNew) {
    updateYamlConfig(configPath, config, result.id);
  }
  console.log(formatCloudflareEnv(config, result.id));
  return result;
}

/**
 * Entry point for direct script execution.
 */
export async function main(customClient?: Mux): Promise<void> {
  const pathArg = parseCliArgs(process.argv);
  try {
    const config = loadYamlConfig(pathArg);
    const client = customClient ?? createMuxClient(config.mux);
    await runSync(pathArg, client);
  } catch (error) {
    console.error("Failed to sync restriction:", error);
    process.exit(1);
  }
}

/**
 * Detects whether the module is being executed directly via CLI.
 */
export function isDirectExecution(argv1?: string): boolean {
  if (!argv1) {
    return false;
  }
  return argv1.endsWith("sync-restrictions.ts") || argv1.endsWith("sync-restrictions.js");
}

/**
 * Executes main CLI flow if script is invoked directly.
 */
export async function executeIfDirect(argv1?: string, customClient?: Mux): Promise<void> {
  if (isDirectExecution(argv1)) {
    await main(customClient);
  }
}

await executeIfDirect(process.argv[1]);
