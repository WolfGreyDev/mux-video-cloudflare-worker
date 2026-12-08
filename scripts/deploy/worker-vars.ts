import type { AccountWorkerConfig } from "../types.js";

/**
 * Resolves optional token expiration variable argument.
 */
export function resolveExpirationVar(expiration?: number | string): readonly string[] {
  if (expiration !== undefined) {
    return ["--var", `TOKEN_EXPIRATION_SECONDS:${expiration}`];
  }
  return [];
}

/**
 * Resolves optional CORS allow origin variable argument.
 */
export function resolveCorsVar(corsOrigin?: string): readonly string[] {
  if (corsOrigin && corsOrigin.length > 0) {
    return ["--var", `CORS_ALLOW_ORIGIN:${corsOrigin}`];
  }
  return [];
}

/**
 * Builds array of `--var KEY:VALUE` arguments from optional worker configuration.
 */
export function buildWranglerVarArguments(workerConfig?: AccountWorkerConfig): readonly string[] {
  if (!workerConfig) {
    return [];
  }
  return [
    ...resolveExpirationVar(workerConfig.token_expiration_seconds),
    ...resolveCorsVar(workerConfig.cors_allow_origin),
  ];
}

/**
 * Combines worker variable arguments with pass-through deployment options.
 */
export function resolveDeployArguments(
  passThroughArguments: readonly string[],
  workerConfig?: AccountWorkerConfig,
): readonly string[] {
  const varArguments = buildWranglerVarArguments(workerConfig);
  return [...varArguments, ...passThroughArguments];
}
