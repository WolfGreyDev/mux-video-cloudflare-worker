import { spawnSync } from "node:child_process";
import console from "node:console";
import process from "node:process";

import { loadYamlConfig } from "./sync-restrictions.js";
import type {
  DeployAccumulator,
  ExtractedConfigOption,
  ParsedDeployArguments,
  SpawnFunction,
  TokenStepResult,
} from "./types.js";

export type {
  DeployAccumulator,
  ExtractedConfigOption,
  ParsedDeployArguments,
  SpawnFunction,
  TokenStepResult,
};

const BINARY_ARGUMENTS_COUNT = 2;

/**
 * Formats a sanitized Cloudflare Worker name from an account name.
 */
export function formatWorkerName(accountName: string): string {
  const lowered = accountName.toLowerCase();
  const replaced = lowered.replaceAll(/[^a-z0-9]+/g, "-");
  const sanitized = replaced.replaceAll(/^-+|-+$/g, "");

  if (!sanitized) {
    throw new Error("Invalid account name for worker");
  }

  return `mux-video-${sanitized}`;
}

/**
 * Checks whether an argument token is an invocation binary or script path.
 */
export function isBinaryArgument(argument: string, index: number): boolean {
  return index < BINARY_ARGUMENTS_COUNT && !argument.startsWith("-");
}

/**
 * Filters out binary and script path arguments from argv.
 */
export function filterOptionArguments(argumentsList: readonly string[]): readonly string[] {
  return argumentsList.filter((argument, index) => !isBinaryArgument(argument, index));
}

/**
 * Checks if token is a separate --config flag followed by a valid path.
 */
export function isSeparateConfigFlag(argument: string, nextArgument?: string): boolean {
  return argument === "--config" && Boolean(nextArgument && !nextArgument.startsWith("-"));
}

/**
 * Extracts configuration path and whether next argument was consumed.
 */
export function extractConfigOption(
  argument: string,
  nextArgument?: string,
): ExtractedConfigOption {
  if (argument.startsWith("--config=")) {
    return { path: argument.slice("--config=".length), consumedNext: false };
  }
  if (isSeparateConfigFlag(argument, nextArgument) && nextArgument) {
    return { path: nextArgument, consumedNext: true };
  }
  return { consumedNext: false };
}

/**
 * Processes a single argument token and returns step result.
 */
export function processArgumentToken(
  currentArgument: string,
  nextArgument?: string,
): TokenStepResult {
  const extracted = extractConfigOption(currentArgument, nextArgument);
  if (extracted.path) {
    return { configPath: extracted.path, consumedNext: extracted.consumedNext };
  }
  if (currentArgument === "--config") {
    return { consumedNext: false };
  }
  return { passThroughArgument: currentArgument, consumedNext: false };
}

/**
 * Appends pass-through argument immutably if defined.
 */
export function appendPassThroughArgument(
  passThroughArguments: readonly string[],
  argumentToAdd?: string,
): readonly string[] {
  if (argumentToAdd) {
    return [...passThroughArguments, argumentToAdd];
  }
  return passThroughArguments;
}

/**
 * Applies token processing step to parsing accumulators.
 */
export function applyTokenStep(
  step: TokenStepResult,
  currentAccumulator: DeployAccumulator,
): DeployAccumulator {
  const updatedPassThrough = appendPassThroughArgument(
    currentAccumulator.passThroughArguments,
    step.passThroughArgument,
  );
  return {
    configPath: step.configPath ?? currentAccumulator.configPath,
    passThroughArguments: updatedPassThrough,
    consumedNext: step.consumedNext,
  };
}

/**
 * Resets consumed next flag on accumulator.
 */
export function resetConsumedNext(accumulator: DeployAccumulator): DeployAccumulator {
  return {
    configPath: accumulator.configPath,
    passThroughArguments: accumulator.passThroughArguments,
    consumedNext: false,
  };
}

/**
 * Iterates through CLI arguments and accumulates config path and pass-through arguments.
 */
export function accumulateDeployTokens(
  commandLineArguments: readonly string[],
): ParsedDeployArguments {
  let accumulator: DeployAccumulator = {
    configPath: "config.example.yaml",
    passThroughArguments: [],
    consumedNext: false,
  };
  for (const [index, currentArgument] of commandLineArguments.entries()) {
    if (accumulator.consumedNext) {
      accumulator = resetConsumedNext(accumulator);
      continue;
    }
    const step = processArgumentToken(currentArgument, commandLineArguments[index + 1]);
    accumulator = applyTokenStep(step, accumulator);
  }
  return {
    configPath: accumulator.configPath,
    passThroughArguments: accumulator.passThroughArguments,
  };
}

/**
 * Parses CLI arguments to extract the configuration path and remaining pass-through arguments.
 */
export function parseDeployArguments(argumentsList: readonly string[]): ParsedDeployArguments {
  const commandLineArguments = filterOptionArguments(argumentsList);
  return accumulateDeployTokens(commandLineArguments);
}

/**
 * Builds the array of command-line arguments to pass to the Wrangler CLI.
 */
export function buildWranglerArguments(
  workerName: string,
  passThroughArguments: readonly string[],
): readonly string[] {
  return ["deploy", "--name", workerName, ...passThroughArguments];
}

/**
 * Orchestrates loading account configuration and invoking the Wrangler deploy command.
 */
export function runDeploy(
  configPath: string,
  passThroughArguments: readonly string[],
  spawnFunction: SpawnFunction = spawnSync,
): number {
  const config = loadYamlConfig(configPath);
  const workerName = formatWorkerName(config.account_name);
  const wranglerArguments = buildWranglerArguments(workerName, passThroughArguments);
  const result = spawnFunction("wrangler", wranglerArguments, {
    stdio: "inherit",
  });
  return result.status ?? 1;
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
