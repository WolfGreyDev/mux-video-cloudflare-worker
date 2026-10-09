/**
 * Represents Cloudflare Worker environment variables and bindings.
 */
export type Env = {
  readonly MUX_SIGNING_KEY_ID: string;
  readonly MUX_PRIVATE_KEY: string;
  readonly TOKEN_TYPES?: string | undefined;
  readonly TOKEN_EXPIRATION_SECONDS?: string | number | undefined;
  readonly MUX_PLAYBACK_RESTRICTION_ID?: string | undefined;
  readonly CORS_ALLOW_ORIGIN?: string | undefined;
};

/**
 * Mapping between token claim names and Mux audience types.
 */
export type TokenMapping = {
  readonly name: string;
  readonly audience: string;
};

/**
 * Validated and normalized Worker runtime configuration.
 */
export type WorkerConfig = {
  readonly tokenTypes: readonly TokenMapping[];
  readonly expirationSeconds: number;
  readonly restrictionId?: string | undefined;
  readonly corsOrigin: string;
};
