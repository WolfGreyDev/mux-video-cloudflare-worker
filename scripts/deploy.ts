import { spawnSync } from "node:child_process";
import console from "node:console";
import process from "node:process";

import {
  filterDeployArguments,
  parseDeployArguments,
  parseDeployFlags,
} from "./deploy/argument-parser.js";
import {
  extractWorkerSecrets,
  formatSecretKeysSummary,
  pruneStalePreviousSecret,
  shouldDeployWorker,
  shouldSyncSecrets,
  syncWorkerSecrets,
} from "./deploy/secret-sync.js";
import { formatWorkerName } from "./deploy/worker-name.js";
import { resolveDeployArguments } from "./deploy/worker-vars.js";
import { loadYamlConfig } from "./sync-restrictions.js";
import type { AccountYamlConfig, DeployFlags, SecretSyncContext, SpawnFunction } from "./types.js";

/**
 * Builds the array of command-line arguments to pass to the Wrangler CLI.
 */
export function buildWranglerArguments(
  workerName: string,
  passThroughArguments: readonly string[],
): readonly string[] {
  const filteredArguments = filterDeployArguments(passThroughArguments);
  return ["deploy", "--name", workerName, ...filteredArguments];
}

/**
 * Executes the worker code deployment step using Wrangler.
 */
export function executeWorkerDeploy(
  workerName: string,
  passThroughArguments: readonly string[],
  spawnFunction: SpawnFunction,
): number {
  const wranglerArguments = buildWranglerArguments(workerName, passThroughArguments);
  const result = spawnFunction("wrangler", wranglerArguments, {
    stdio: "inherit",
  });
  return result.status ?? 1;
}

/**
 * Executes code deploy if required by flags and returns exit code.
 */
export function executeDeployStep(
  workerName: string,
  passThroughArguments: readonly string[],
  spawnFunction: SpawnFunction,
): number {
  const flags = parseDeployFlags(passThroughArguments);
  if (!shouldDeployWorker(flags)) {
    return 0;
  }
  return executeWorkerDeploy(workerName, passThroughArguments, spawnFunction);
}

/**
 * Handles secret synchronization preview in dry-run mode.
 */
function handleDryRunSecretsSync(context: SecretSyncContext, spawnFunction: SpawnFunction): number {
  const pruneStatus = pruneStalePreviousSecret(context, spawnFunction);
  if (pruneStatus !== 0) {
    return pruneStatus;
  }
  const keys = formatSecretKeysSummary(context.secrets).join(", ");
  console.log(`[dry-run] Would sync secrets: ${keys}`);
  return 0;
}

/**
 * Handles live secret synchronization including pruning and bulk upload.
 */
function handleLiveSecretsSync(context: SecretSyncContext, spawnFunction: SpawnFunction): number {
  if (!shouldSyncSecrets(context.flags)) {
    return 0;
  }
  const pruneStatus = pruneStalePreviousSecret(context, spawnFunction);
  if (pruneStatus !== 0) {
    return pruneStatus;
  }
  return syncWorkerSecrets(context.workerName, context.secrets, spawnFunction);
}

/**
 * Handles secret synchronization and logging for deploy workflow.
 */
export function handleSecretsSync(
  context: SecretSyncContext,
  spawnFunction: SpawnFunction,
): number {
  if (context.flags.dryRun) {
    return handleDryRunSecretsSync(context, spawnFunction);
  }
  return handleLiveSecretsSync(context, spawnFunction);
}

/**
 * Creates context object for secret synchronization.
 */
export function createSecretSyncContext(
  workerName: string,
  config: AccountYamlConfig,
  flags: DeployFlags,
): SecretSyncContext {
  const secrets = extractWorkerSecrets(config);
  const hasPreviousSecret = Boolean(
    config.ticket?.previous_secret && config.ticket.previous_secret.trim().length > 0,
  );
  return { workerName, secrets, flags, hasPreviousSecret };
}

/**
 * Orchestrates deploying the worker and synchronizing secrets.
 */
export function runDeploy(
  configPath: string,
  passThroughArguments: readonly string[],
  spawnFunction: SpawnFunction = spawnSync,
): number {
  const config = loadYamlConfig(configPath);
  const workerName = formatWorkerName(config.account_name);
  const deployArgs = resolveDeployArguments(passThroughArguments, config.worker);
  const deployStatus = executeDeployStep(workerName, deployArgs, spawnFunction);
  if (deployStatus !== 0) {
    return deployStatus;
  }
  const flags = parseDeployFlags(passThroughArguments);
  return handleSecretsSync(createSecretSyncContext(workerName, config, flags), spawnFunction);
}

/**
 * CLI entrypoint for deploying a Cloudflare Worker for a specific account.
 */
export function main(
  argumentsList: readonly string[] = process.argv,
  spawnFunction?: SpawnFunction,
): void {
  try {
    const { configPath, passThroughArguments } = parseDeployArguments(argumentsList);
    const exitCode = runDeploy(configPath, passThroughArguments, spawnFunction);
    if (exitCode !== 0) {
      process.exit(exitCode);
    }
  } catch (error: unknown) {
    console.error("Failed to deploy worker:", error);
    process.exit(1);
  }
}

/**
 * Detects whether the module is being executed directly via CLI.
 */
export function isDirectExecution(fileIdentifier?: string): boolean {
  if (!fileIdentifier) {
    return false;
  }
  return fileIdentifier.endsWith("deploy.ts") || fileIdentifier.endsWith("deploy.js");
}

/**
 * Executes main CLI flow if script is invoked directly.
 */
export function executeIfDirect(
  fileIdentifier?: string,
  argumentsList?: readonly string[],
  spawnFunction?: SpawnFunction,
): void {
  if (isDirectExecution(fileIdentifier)) {
    main(argumentsList, spawnFunction);
  }
}

executeIfDirect(process.argv[1]);
