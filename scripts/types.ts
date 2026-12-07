import { z } from "zod";

/**
 * Zod schema for Mux credentials configuration in account YAML.
 */
export const AccountMuxConfigSchema = z.object({
  token_id: z.string().min(1, "token_id is required"),
  token_secret: z.string().min(1, "token_secret is required"),
  signing_key_id: z.string().min(1, "signing_key_id is required"),
  private_key: z.string().min(1, "private_key is required"),
});

export type AccountMuxConfig = z.infer<typeof AccountMuxConfigSchema>;

/**
 * Zod schema for playback restriction configuration in account YAML.
 */
export const AccountPlaybackRestrictionConfigSchema = z.object({
  id: z.string().optional(),
  allow_no_referrer: z.boolean().optional(),
  allowed_domains: z
    .array(z.string().min(1))
    .min(1, "allowed_domains must contain at least one domain")
    .readonly(),
});

export type AccountPlaybackRestrictionConfig = z.infer<
  typeof AccountPlaybackRestrictionConfigSchema
>;

/**
 * Zod schema for ticket authentication configuration in account YAML.
 */
export const AccountTicketConfigSchema = z.object({
  secret: z.string().min(1, "ticket secret is required"),
  previous_secret: z.string().optional(),
  max_age_seconds: z.union([z.string(), z.number()]).optional(),
});

export type AccountTicketConfig = z.infer<typeof AccountTicketConfigSchema>;

/**
 * Zod schema for root account YAML configuration.
 */
export const AccountYamlConfigSchema = z.object({
  account_name: z.string().min(1, "Missing account_name"),
  mux: AccountMuxConfigSchema,
  playback_restriction: AccountPlaybackRestrictionConfigSchema,
  ticket: AccountTicketConfigSchema.optional(),
});

export type AccountYamlConfig = z.infer<typeof AccountYamlConfigSchema>;

/**
 * Zod schema for child process spawn status result.
 */
export const SpawnSyncResultSchema = z.object({
  status: z.number().nullable(),
});

export type SpawnSyncResult = z.infer<typeof SpawnSyncResultSchema>;

/**
 * Zod schema for parsed CLI deployment arguments.
 */
export const ParsedDeployArgumentsSchema = z.object({
  configPath: z.string().min(1),
  passThroughArguments: z.array(z.string()).readonly(),
});

export type ParsedDeployArguments = z.infer<typeof ParsedDeployArgumentsSchema>;

/**
 * Zod schema for extracted configuration option step.
 */
export const ExtractedConfigOptionSchema = z.object({
  path: z.string().optional(),
  consumedNext: z.boolean(),
});

export type ExtractedConfigOption = z.infer<typeof ExtractedConfigOptionSchema>;

/**
 * Zod schema for single CLI argument token step result.
 */
export const TokenStepResultSchema = z.object({
  configPath: z.string().optional(),
  passThroughArgument: z.string().optional(),
  consumedNext: z.boolean(),
});

export type TokenStepResult = z.infer<typeof TokenStepResultSchema>;

/**
 * Zod schema for deployment argument parsing accumulator.
 */
export const DeployAccumulatorSchema = z.object({
  configPath: z.string().min(1),
  passThroughArguments: z.array(z.string()).readonly(),
  consumedNext: z.boolean(),
});

export type DeployAccumulator = z.infer<typeof DeployAccumulatorSchema>;

/**
 * Zod schema for map of secret key-value pairs uploaded to Cloudflare.
 */
export const WorkerSecretsRecordSchema = z.record(z.string(), z.string()).readonly();

export type WorkerSecretsRecord = z.infer<typeof WorkerSecretsRecordSchema>;

/**
 * Zod schema for parsed deployment execution control flags.
 */
export const DeployFlagsSchema = z.object({
  skipSecrets: z.boolean(),
  secretsOnly: z.boolean(),
  dryRun: z.boolean(),
});

export type DeployFlags = z.infer<typeof DeployFlagsSchema>;

/**
 * Zod schema for secret synchronization context.
 */
export const SecretSyncContextSchema = z.object({
  workerName: z.string().min(1),
  secrets: WorkerSecretsRecordSchema,
  flags: DeployFlagsSchema,
});

export type SecretSyncContext = z.infer<typeof SecretSyncContextSchema>;

/**
 * Function type signature for spawning child processes.
 */
export type SpawnFunction = (
  command: string,
  commandArguments: readonly string[],
  options: {
    readonly stdio: "inherit" | readonly ["pipe", "inherit", "inherit"];
    readonly input?: string;
  },
) => SpawnSyncResult;
