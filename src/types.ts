import { z } from "zod";

/**
 * Zod schema for Cloudflare Worker environment variables and bindings.
 */
export const EnvSchema = z.object({
  MUX_SIGNING_KEY_ID: z.string().min(1, "MUX_SIGNING_KEY_ID is required"),
  MUX_PRIVATE_KEY: z.string().min(1, "MUX_PRIVATE_KEY is required"),
  TOKEN_TYPES: z.string().optional(),
  TOKEN_EXPIRATION_SECONDS: z.union([z.string(), z.number()]).optional(),
  MUX_PLAYBACK_RESTRICTION_ID: z.string().optional(),
  CORS_ALLOW_ORIGIN: z.string().optional(),
});

/**
 * Represents Cloudflare Worker environment variables and bindings.
 */
export type Env = z.infer<typeof EnvSchema>;

/**
 * Zod schema for mapping between token claim names and Mux audience types.
 */
export const TokenMappingSchema = z.object({
  name: z.string().min(1),
  audience: z.string().min(1),
});

/**
 * Mapping between token claim names and Mux audience types.
 */
export type TokenMapping = z.infer<typeof TokenMappingSchema>;

/**
 * Zod schema for validated and normalized Worker runtime configuration.
 */
export const WorkerConfigSchema = z.object({
  tokenTypes: z.array(TokenMappingSchema),
  expirationSeconds: z.number().int().positive(),
  restrictionId: z.string().optional(),
  corsOrigin: z.string(),
});

/**
 * Validated and normalized Worker runtime configuration.
 */
export type WorkerConfig = z.infer<typeof WorkerConfigSchema>;
