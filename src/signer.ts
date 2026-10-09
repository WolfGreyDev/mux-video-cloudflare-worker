import { Mux } from "@mux/ts";

import type { Env, TokenMapping, WorkerConfig } from "@/types.js";

export type MuxSignType = "video" | "thumbnail" | "storyboard" | "drm_license" | "gif" | "stats";

export type SignContext = {
  readonly mux: Mux;
  readonly videoId: string;
  readonly config: WorkerConfig;
};

/**
 * Constructs token claims payload including playback restrictions if present.
 */
export function buildTokenClaims(restrictionId?: string): Record<string, string> {
  if (restrictionId) {
    return { playback_restriction_id: restrictionId };
  }
  return {};
}

const AUDIENCE_MAP: ReadonlyMap<string, MuxSignType> = new Map([
  ["v", "video"],
  ["video", "video"],
  ["t", "thumbnail"],
  ["thumbnail", "thumbnail"],
  ["s", "storyboard"],
  ["storyboard", "storyboard"],
  ["d", "drm_license"],
  ["drm_license", "drm_license"],
  ["g", "gif"],
  ["gif", "gif"],
  ["stats", "stats"],
]);

/**
 * Resolves an audience character code to a Mux sign type.
 */
export function resolveSignType(audience: string): MuxSignType {
  return AUDIENCE_MAP.get(audience) ?? "video";
}

/**
 * Factory function creating a Mux client instance for signing.
 */
export function createMuxClient(keyId: string, privateKeyPem: string): Mux {
  return new Mux({
    jwtSigningKey: keyId,
    jwtPrivateKey: privateKeyPem,
  });
}

/**
 * Signs a single Mux JWT token for a specific token mapping.
 */
export async function signSingleToken(
  context: SignContext,
  mapping: TokenMapping,
): Promise<readonly [string, string]> {
  const signType = resolveSignType(mapping.audience);
  const tokenParams = buildTokenClaims(context.config.restrictionId);

  const token = await context.mux.jwt.signPlaybackId(context.videoId, {
    type: signType,
    expiration: `${context.config.expirationSeconds}s`,
    params: tokenParams,
  });

  return [mapping.name, token] as const;
}

/**
 * Signs all configured token types for a video ID.
 */
export async function signTokens(
  videoId: string,
  config: WorkerConfig,
  env: Env,
): Promise<Record<string, string>> {
  const mux = createMuxClient(env.MUX_SIGNING_KEY_ID, env.MUX_PRIVATE_KEY);
  const context: SignContext = { mux, videoId, config };

  const tasks = config.tokenTypes.map(async (mapping: TokenMapping) =>
    signSingleToken(context, mapping),
  );
  const entries = await Promise.all(tasks);

  return Object.fromEntries(entries);
}
