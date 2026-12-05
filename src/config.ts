import { EnvSchema, TokenMappingSchema, WorkerConfigSchema } from "@/types.js";
import type { Env, TokenMapping, WorkerConfig } from "@/types.js";

const DEFAULT_TOKEN_TYPES: readonly TokenMapping[] = [
  { name: "playback", audience: "v" },
  { name: "thumbnail", audience: "t" },
  { name: "storyboard", audience: "s" },
];

const DEFAULT_EXPIRATION_SECONDS = 7200;
const DEFAULT_CORS_ORIGIN = "*";

/**
 * Parses a single name:audience token segment.
 */
export function parseMappingSegment(segment: string): TokenMapping | undefined {
  const colonIndex = segment.indexOf(":");
  if (colonIndex <= 0) {
    return undefined;
  }
  const parsed = TokenMappingSchema.safeParse({
    name: segment.slice(0, colonIndex).trim(),
    audience: segment.slice(colonIndex + 1).trim(),
  });
  return parsed.success ? parsed.data : undefined;
}

/**
 * Extracts valid token mappings from raw string segments.
 */
export function extractValidMappings(segments: readonly string[]): readonly TokenMapping[] {
  const mappings: TokenMapping[] = [];

  for (const segment of segments) {
    const mapping = parseMappingSegment(segment);
    if (mapping) {
      mappings.push(mapping);
    }
  }

  return mappings;
}

/**
 * Parses a comma-separated string of token mappings.
 */
export function parseTokenTypes(raw?: string): readonly TokenMapping[] {
  if (!raw || raw.trim().length === 0) {
    return DEFAULT_TOKEN_TYPES;
  }

  const mappings = extractValidMappings(raw.trim().split(","));
  if (mappings.length === 0) {
    return DEFAULT_TOKEN_TYPES;
  }

  return mappings;
}

/**
 * Normalizes a finite positive number for token expiration.
 */
export function parseNumericValue(num: number): number {
  if (Number.isFinite(num) && num > 0) {
    return Math.floor(num);
  }
  return DEFAULT_EXPIRATION_SECONDS;
}

/**
 * Parses a numeric string for token expiration.
 */
export function parseNumericString(val: string): number {
  const parsed = Number(val.trim());
  return parseNumericValue(parsed);
}

/**
 * Parses and validates the token expiration time in seconds.
 */
export function parseExpiration(raw?: string | number): number {
  if (raw === undefined) {
    return DEFAULT_EXPIRATION_SECONDS;
  }

  if (typeof raw === "number") {
    return parseNumericValue(raw);
  }

  return parseNumericString(raw);
}

/**
 * Parses and returns the CORS allow-origin header value.
 */
export function parseCorsOrigin(raw?: string): string {
  if (!raw) {
    return DEFAULT_CORS_ORIGIN;
  }

  const trimmed = raw.trim();
  return trimmed.length > 0 ? trimmed : DEFAULT_CORS_ORIGIN;
}

/**
 * Parses and returns an optional trimmed non-empty string.
 */
export function parseOptionalTrimmed(raw?: string): string | undefined {
  if (!raw) {
    return undefined;
  }

  const trimmed = raw.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

/**
 * Parses and returns the optional restriction ID.
 */
export function parseRestrictionId(raw?: string): string | undefined {
  return parseOptionalTrimmed(raw);
}

/**
 * Parses active ticket verification secrets from current and optional previous values.
 */
export function parseTicketSecrets(current?: string, previous?: string): readonly string[] {
  const primary = parseOptionalTrimmed(current);
  if (!primary) {
    return [];
  }

  const secondary = parseOptionalTrimmed(previous);
  return secondary ? [primary, secondary] : [primary];
}

/**
 * Parses and validates the optional maximum future ticket age in seconds.
 */
export function parseTicketMaxAge(raw?: string | number): number | undefined {
  const parsed = typeof raw === "string" ? Number(raw.trim()) : Number(raw);
  const floored = Math.floor(parsed);
  if (Number.isFinite(floored) && floored > 0) {
    return floored;
  }
  return undefined;
}

/**
 * Parses Cloudflare Worker environment variables into a typed WorkerConfig.
 */
export function parseConfig(env: Env): WorkerConfig {
  const validatedEnv = EnvSchema.parse(env);

  return WorkerConfigSchema.parse({
    tokenTypes: parseTokenTypes(validatedEnv.TOKEN_TYPES),
    expirationSeconds: parseExpiration(validatedEnv.TOKEN_EXPIRATION_SECONDS),
    restrictionId: parseRestrictionId(validatedEnv.MUX_PLAYBACK_RESTRICTION_ID),
    corsOrigin: parseCorsOrigin(validatedEnv.CORS_ALLOW_ORIGIN),
    ticketSecrets: parseTicketSecrets(
      validatedEnv.TICKET_SECRET,
      validatedEnv.TICKET_SECRET_PREVIOUS,
    ),
    ticketMaxAgeSeconds: parseTicketMaxAge(validatedEnv.TICKET_MAX_AGE_SECONDS),
  });
}
