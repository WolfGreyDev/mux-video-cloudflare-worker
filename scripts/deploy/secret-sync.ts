import { spawnSync } from "node:child_process";
import console from "node:console";
import { z } from "zod";

import type {
  AccountTicketConfig,
  AccountYamlConfig,
  DeployFlags,
  SecretSyncContext,
  SpawnFunction,
  WorkerSecretsListResult,
} from "../types.js";

/**
 * Resolves optional previous ticket secret pair if defined and non-empty.
 */
function resolvePreviousSecretPair(previousSecret?: string): Record<string, string> {
  if (previousSecret && previousSecret.length > 0) {
    return { TICKET_SECRET_PREVIOUS: previousSecret };
  }
  return {};
}

/**
 * Resolves optional ticket maximum age pair if defined and non-empty.
 */
function resolveMaxAgePair(maxAgeSeconds?: string | number): Record<string, string> {
  const formatted = maxAgeSeconds === undefined ? "" : String(maxAgeSeconds).trim();
  if (formatted.length > 0) {
    return { TICKET_MAX_AGE_SECONDS: formatted };
  }
  return {};
}

/**
 * Extracts optional ticket secrets from ticket configuration.
 */
export function extractTicketSecrets(ticket?: AccountTicketConfig): Record<string, string> {
  if (!ticket) {
    return {};
  }
  return {
    TICKET_SECRET: ticket.secret,
    ...resolvePreviousSecretPair(ticket.previous_secret),
    ...resolveMaxAgePair(ticket.max_age_seconds),
  };
}

/**
 * Resolves optional restriction ID pair if defined and non-empty.
 */
function resolveRestrictionPair(restrictionId?: string): Record<string, string> {
  if (restrictionId && restrictionId.length > 0) {
    return { MUX_PLAYBACK_RESTRICTION_ID: restrictionId };
  }
  return {};
}

/**
 * Extracts Mux credentials and optional playback restriction ID.
 */
export function extractMuxSecrets(config: AccountYamlConfig): Record<string, string> {
  return {
    MUX_SIGNING_KEY_ID: config.mux.signing_key_id,
    MUX_PRIVATE_KEY: config.mux.private_key,
    ...resolveRestrictionPair(config.playback_restriction.id),
  };
}

/**
 * Extracts non-empty worker secrets from account YAML configuration.
 */
export function extractWorkerSecrets(config: AccountYamlConfig): Record<string, string> {
  return {
    ...extractMuxSecrets(config),
    ...extractTicketSecrets(config.ticket),
  };
}

/**
 * Returns sorted list of secret keys for summary display.
 */
export function formatSecretKeysSummary(secrets: Record<string, string>): readonly string[] {
  return Object.keys(secrets).toSorted();
}

/**
 * Builds the array of command-line arguments to pass to wrangler secret bulk.
 */
export function buildWranglerSecretBulkArguments(workerName: string): readonly string[] {
  return ["secret", "bulk", "--name", workerName];
}

/**
 * Builds command-line arguments to list secrets on a worker.
 */
export function buildWranglerSecretListArguments(workerName: string): readonly string[] {
  return ["secret", "list", "--name", workerName, "--format", "json"];
}

/**
 * Builds command-line arguments to delete a secret from a worker.
 */
export function buildWranglerSecretDeleteArguments(
  workerName: string,
  secretName: string,
): readonly string[] {
  return ["secret", "delete", secretName, "--name", workerName];
}

/**
 * Zod schema for wrangler secret list item.
 */
const SecretListItemSchema = z.object({
  name: z.string(),
});

/**
 * Converts stdout content to string safely.
 */
function stringifyStdout(rawStdout?: unknown): string {
  if (typeof rawStdout === "string") {
    return rawStdout;
  }
  if (rawStdout instanceof Uint8Array) {
    return new TextDecoder().decode(rawStdout);
  }
  return "";
}

/**
 * Parses JSON content into an unknown array safely.
 */
function parseJsonArray(content: string): readonly unknown[] | null {
  try {
    const parsed: unknown = JSON.parse(content);
    return Array.isArray(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

/**
 * Extracts secret names from an array of parsed objects.
 */
function extractSecretNamesFromArray(items: readonly unknown[]): readonly string[] {
  const names: string[] = [];
  for (const item of items) {
    const result = SecretListItemSchema.safeParse(item);
    if (result.success) {
      names.push(result.data.name);
    }
  }
  return names;
}

/**
 * Parses secret names from wrangler secret list stdout.
 */
export function parseWorkerSecretNames(rawStdout?: unknown): readonly string[] | null {
  const content = stringifyStdout(rawStdout).trim();
  if (content.length === 0) {
    return null;
  }
  const items = parseJsonArray(content);
  if (items === null) {
    return null;
  }
  return extractSecretNamesFromArray(items);
}

/**
 * Evaluates parsed worker secret names and returns listing result.
 */
function resolveSecretNamesResult(workerName: string, rawStdout: unknown): WorkerSecretsListResult {
  const names = parseWorkerSecretNames(rawStdout);
  if (names === null) {
    console.error(`Failed to parse worker secrets list for ${workerName}`);
    return { success: false, status: 1 };
  }
  return { success: true, names };
}

/**
 * Queries remote worker secret names using wrangler secret list.
 */
export function listWorkerSecretNames(
  workerName: string,
  spawnFunction: SpawnFunction = spawnSync,
): WorkerSecretsListResult {
  const commandArguments = buildWranglerSecretListArguments(workerName);
  const result = spawnFunction("wrangler", commandArguments, {
    stdio: ["pipe", "pipe", "inherit"],
  });
  const status = result.status ?? 1;
  if (status !== 0) {
    console.error(`Failed to list worker secrets for ${workerName} (exit status: ${status})`);
    return { success: false, status };
  }
  return resolveSecretNamesResult(workerName, result.stdout);
}

/**
 * Determines whether stale previous secret pruning should proceed.
 */
function shouldPrunePreviousSecret(context: SecretSyncContext): boolean {
  return !context.hasPreviousSecret && !context.flags.skipSecrets;
}

/**
 * Executes wrangler secret delete non-interactively and logs output.
 */
function executeSecretDelete(
  workerName: string,
  secretName: string,
  spawnFunction: SpawnFunction,
): number {
  const deleteArgs = buildWranglerSecretDeleteArguments(workerName, secretName);
  const result = spawnFunction("wrangler", deleteArgs, {
    stdio: ["pipe", "inherit", "inherit"],
    input: "y\n",
  });
  const status = result.status ?? 1;
  if (status === 0) {
    console.log(`Deleted stale secret: ${secretName}`);
  } else {
    console.error(`Failed to delete stale secret ${secretName} (exit status: ${status})`);
  }
  return status;
}

/**
 * Handles action when stale previous secret exists on remote worker.
 */
function handlePruneAction(context: SecretSyncContext, spawnFunction: SpawnFunction): number {
  if (context.flags.dryRun) {
    console.log("[dry-run] Would delete stale secret: TICKET_SECRET_PREVIOUS");
    return 0;
  }
  return executeSecretDelete(context.workerName, "TICKET_SECRET_PREVIOUS", spawnFunction);
}

/**
 * Resolves pruning action from listed remote secrets.
 */
function resolvePruneAction(
  context: SecretSyncContext,
  listResult: WorkerSecretsListResult,
  spawnFunction: SpawnFunction,
): number {
  if (!listResult.success) {
    return listResult.status;
  }
  if (!listResult.names.includes("TICKET_SECRET_PREVIOUS")) {
    return 0;
  }
  return handlePruneAction(context, spawnFunction);
}

/**
 * Prunes TICKET_SECRET_PREVIOUS from worker if absent in configuration and present remotely.
 */
export function pruneStalePreviousSecret(
  context: SecretSyncContext,
  spawnFunction: SpawnFunction = spawnSync,
): number {
  if (!shouldPrunePreviousSecret(context)) {
    return 0;
  }
  const listResult = listWorkerSecretNames(context.workerName, spawnFunction);
  return resolvePruneAction(context, listResult, spawnFunction);
}

/**
 * Determines whether worker code should be deployed based on control flags.
 */
export function shouldDeployWorker(flags: DeployFlags): boolean {
  return !flags.secretsOnly;
}

/**
 * Determines whether worker secrets should be synced based on control flags.
 */
export function shouldSyncSecrets(flags: DeployFlags): boolean {
  return !flags.skipSecrets && !flags.dryRun;
}

/**
 * Executes wrangler secret bulk to push secrets atomically via standard input.
 */
export function syncWorkerSecrets(
  workerName: string,
  secrets: Record<string, string>,
  spawnFunction: SpawnFunction = spawnSync,
): number {
  const commandArguments = buildWranglerSecretBulkArguments(workerName);
  const jsonPayload = JSON.stringify(secrets);
  const result = spawnFunction("wrangler", commandArguments, {
    stdio: ["pipe", "inherit", "inherit"],
    input: jsonPayload,
  });
  return result.status ?? 1;
}
