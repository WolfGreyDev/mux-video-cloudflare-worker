import { spawnSync } from "node:child_process";

import type { AccountYamlConfig, DeployFlags, SpawnFunction } from "../types.js";

/**
 * Extracts non-empty worker secrets from account YAML configuration.
 */
export function extractWorkerSecrets(config: AccountYamlConfig): Record<string, string> {
  const secrets: Record<string, string> = {
    MUX_SIGNING_KEY_ID: config.mux.signing_key_id,
    MUX_PRIVATE_KEY: config.mux.private_key,
  };
  const restrictionId = config.playback_restriction.id;
  if (restrictionId && restrictionId.length > 0) {
    secrets["MUX_PLAYBACK_RESTRICTION_ID"] = restrictionId;
  }
  return secrets;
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
    stdio: "inherit",
    input: jsonPayload,
  });
  return result.status ?? 1;
}
