import { spawnSync } from "node:child_process";

import type {
  AccountTicketConfig,
  AccountYamlConfig,
  DeployFlags,
  SpawnFunction,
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
