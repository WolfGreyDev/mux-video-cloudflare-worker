import { z } from "zod";

const SUBJECT_MAX_LENGTH = 128;
const SIG_HEX_REGEX = /^[0-9a-fA-F]{64}$/;
const VIDEO_ID_REGEX = /^[A-Za-z0-9]+$/;
const VIDEO_ID_MAX_LENGTH = 128;

/**
 * Valid Mux audience claim types.
 */
export const MuxAudienceSchema = z.enum([
  "v",
  "video",
  "t",
  "thumbnail",
  "s",
  "storyboard",
  "d",
  "drm_license",
  "g",
  "gif",
  "stats",
]);

export type MuxAudience = z.infer<typeof MuxAudienceSchema>;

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
  TICKET_SECRET: z.string().optional(),
  TICKET_SECRET_PREVIOUS: z.string().optional(),
  TICKET_MAX_AGE_SECONDS: z.union([z.string(), z.number()]).optional(),
});

/**
 * Represents Cloudflare Worker environment variables and bindings.
 */
export type Env = z.infer<typeof EnvSchema>;

/**
 * Zod schema for mapping between token claim names and Mux audience types.
 */
export const TokenMappingSchema = z.object({
  name: z.string().trim().min(1, "Token mapping name is required"),
  audience: MuxAudienceSchema,
});

/**
 * Mapping between token claim names and Mux audience types.
 */
export type TokenMapping = z.infer<typeof TokenMappingSchema>;

/**
 * Zod schema for validated and normalized Worker runtime configuration.
 */
export const WorkerConfigSchema = z.object({
  tokenTypes: z.array(TokenMappingSchema).min(1, "At least one token mapping is required"),
  expirationSeconds: z.number().int().positive(),
  restrictionId: z.string().optional(),
  corsOrigin: z.string().min(1, "CORS origin is required"),
  ticketSecrets: z.array(z.string().min(1)).default([]),
  ticketMaxAgeSeconds: z.number().int().positive().optional(),
});

/**
 * Validated and normalized Worker runtime configuration.
 */
export type WorkerConfig = z.infer<typeof WorkerConfigSchema>;

/**
 * Zod schema for validated Mux playback videoId.
 */
export const VideoIdSchema = z
  .string({ error: "Missing required query parameter: videoId" })
  .trim()
  .min(1, "Missing required query parameter: videoId")
  .max(VIDEO_ID_MAX_LENGTH, "videoId exceeds maximum length of 128 characters")
  .regex(VIDEO_ID_REGEX, "videoId must be an alphanumeric string");

export type VideoId = z.infer<typeof VideoIdSchema>;

/**
 * Checks whether a candidate string matches the videoId format (alphanumeric, 1-128 chars).
 */
export function isValidVideoIdFormat(value: string): boolean {
  return VideoIdSchema.safeParse(value).success;
}

/**
 * Zod schema for signing request body parameters.
 */
export const SignRequestBodySchema = z.object({
  videoId: VideoIdSchema,
  subject: z
    .string()
    .trim()
    .max(SUBJECT_MAX_LENGTH, "subject exceeds maximum length of 128 characters")
    .optional(),
  exp: z.coerce
    .number({ error: "exp must be an integer" })
    .int("exp must be an integer")
    .optional(),
  sig: z.string().regex(SIG_HEX_REGEX, "sig must be a 64-character hex string").optional(),
});

export type SignRequestBody = z.infer<typeof SignRequestBodySchema>;

/**
 * Zod schema for /sign endpoint query parameters.
 */
export const SignQuerySchema = SignRequestBodySchema;

export type SignQuery = z.infer<typeof SignQuerySchema>;
