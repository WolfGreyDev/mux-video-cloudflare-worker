import path from "node:path";

import type {
  DeployAccumulator,
  DeployFlags,
  ExtractedConfigOption,
  ParsedDeployArguments,
  TokenStepResult,
} from "../types.js";

const BINARY_ARGUMENTS_COUNT = 2;
const EXAMPLE_CONFIG_BASENAME = "config.example.yaml";

/**
 * Validates that configPath is explicitly provided and does not point to config.example.yaml.
 */
export function validateConfigPath(configPath: string): string {
  const trimmed = configPath.trim();
  if (trimmed.length === 0) {
    throw new Error(
      "Missing required --config option. Specify an account configuration file, e.g., --config accounts/<account>.yaml",
    );
  }
  if (path.basename(trimmed) === EXAMPLE_CONFIG_BASENAME) {
    throw new Error(
      "Cannot deploy using config.example.yaml. Please specify a valid account configuration, e.g., --config accounts/<account>.yaml",
    );
  }
  return trimmed;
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
    configPath: "",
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
  const parsed = accumulateDeployTokens(commandLineArguments);
  const validatedConfigPath = validateConfigPath(parsed.configPath);
  return {
    configPath: validatedConfigPath,
    passThroughArguments: parsed.passThroughArguments,
  };
}

/**
 * Parses execution control flags from pass-through arguments list.
 */
export function parseDeployFlags(passThroughArguments: readonly string[]): DeployFlags {
  const skipSecrets =
    passThroughArguments.includes("--skip-secrets") ||
    passThroughArguments.includes("--no-secrets");
  const secretsOnly = passThroughArguments.includes("--secrets-only");
  const dryRun = passThroughArguments.includes("--dry-run");

  return { skipSecrets, secretsOnly, dryRun };
}

/**
 * Filters out deployment control flags from arguments passed directly to Wrangler deploy.
 */
export function filterDeployArguments(passThroughArguments: readonly string[]): readonly string[] {
  return passThroughArguments.filter(
    (argument) =>
      argument !== "--skip-secrets" && argument !== "--no-secrets" && argument !== "--secrets-only",
  );
}
