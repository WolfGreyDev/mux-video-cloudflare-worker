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

const MIN_TICKET_SECRET_LENGTH = 32;
const DISALLOWED_PLACEHOLDER_PREFIX = "YOUR_";
const EXAMPLE_PLACEHOLDER_SECRET = "YOUR_TICKET_SECRET_HMAC_KEY";

/**
 * Zod schema for strictly positive integer representation (number or string).
 */
export const PositiveIntegerSchema = z.union(
  [
    z.number().int("Value must be a positive integer").positive("Value must be a positive integer"),
    z
      .string()
      .trim()
      .regex(/^[1-9]\d*$/, "Value must be a positive integer"),
  ],
  {
    error: "Value must be a positive integer",
  },
);

export type PositiveInteger = z.infer<typeof PositiveIntegerSchema>;

/**
 * Zod schema for validated ticket secret key string.
 */
export const TicketSecretStringSchema = z
  .string({ error: "ticket secret is required" })
  .trim()
  .min(1, "ticket secret is required")
  .refine(
    (val) => !val.includes(DISALLOWED_PLACEHOLDER_PREFIX) && val !== EXAMPLE_PLACEHOLDER_SECRET,
    { message: "ticket secret must not contain placeholder values" },
  )
  .min(MIN_TICKET_SECRET_LENGTH, "ticket secret must be at least 32 characters");

/**
 * Zod schema for ticket authentication configuration in account YAML.
 */
export const AccountTicketConfigSchema = z
  .object({
    secret: TicketSecretStringSchema,
    previous_secret: TicketSecretStringSchema.optional(),
    max_age_seconds: PositiveIntegerSchema.optional(),
  })
  .refine((data) => !data.previous_secret || data.previous_secret !== data.secret, {
    message: "previous_secret must not equal secret",
  });

export type AccountTicketConfig = z.infer<typeof AccountTicketConfigSchema>;

/**
 * Zod schema for optional per-account Cloudflare Worker runtime variables.
 */
export const AccountWorkerConfigSchema = z.object({
  token_expiration_seconds: PositiveIntegerSchema.optional(),
  cors_allow_origin: z.string().trim().min(1, "cors_allow_origin cannot be empty").optional(),
});

export type AccountWorkerConfig = z.infer<typeof AccountWorkerConfigSchema>;

/**
 * Zod schema for root account YAML configuration.
 */
export const AccountYamlConfigSchema = z.object({
  account_name: z.string().min(1, "Missing account_name"),
  mux: AccountMuxConfigSchema,
  playback_restriction: AccountPlaybackRestrictionConfigSchema,
  ticket: AccountTicketConfigSchema.optional(),
  worker: AccountWorkerConfigSchema.optional(),
});

export type AccountYamlConfig = z.infer<typeof AccountYamlConfigSchema>;

/**
 * Zod schema for child process spawn status result.
 */
export const SpawnSyncResultSchema = z.object({
  status: z.number().nullable(),
  stdout: z.unknown().optional(),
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
  configPath: z.string(),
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
  hasPreviousSecret: z.boolean().optional(),
});

export type SecretSyncContext = z.infer<typeof SecretSyncContextSchema>;

/**
 * Result of querying remote worker secrets list.
 */
export type WorkerSecretsListResult =
  | { readonly success: true; readonly names: readonly string[] }
  | { readonly success: false; readonly status: number };

/**
 * Function type signature for spawning child processes.
 */
export type SpawnFunction = (
  command: string,
  commandArguments: readonly string[],
  options?: {
    readonly stdio?:
      | "inherit"
      | readonly ["pipe", "inherit", "inherit"]
      | readonly ["pipe", "pipe", "inherit"];
    readonly input?: string;
  },
) => SpawnSyncResult;
