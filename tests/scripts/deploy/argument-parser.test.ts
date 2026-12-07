import { describe, expect, test } from "vitest";

import {
  accumulateDeployTokens,
  appendPassThroughArgument,
  applyTokenStep,
  extractConfigOption,
  filterDeployArguments,
  filterOptionArguments,
  isBinaryArgument,
  isSeparateConfigFlag,
  parseDeployArguments,
  parseDeployFlags,
  processArgumentToken,
  resetConsumedNext,
} from "../../../scripts/deploy/argument-parser.js";

describe("argument-parser", () => {
  describe("isBinaryArgument", () => {
    test("returns true for binary and script args at indices 0 and 1 without leading hyphens", () => {
      expect(isBinaryArgument("node", 0)).toBe(true);
      expect(isBinaryArgument("deploy.ts", 1)).toBe(true);
    });

    test("returns false for index >= 2 or args with leading hyphens", () => {
      expect(isBinaryArgument("--dry-run", 0)).toBe(false);
      expect(isBinaryArgument("--config", 1)).toBe(false);
      expect(isBinaryArgument("param", 2)).toBe(false);
    });
  });

  describe("filterOptionArguments", () => {
    test("filters out first two binary arguments when non-flag", () => {
      const filtered = filterOptionArguments(["node", "deploy.ts", "--dry-run", "extra"]);
      expect(filtered).toStrictEqual(["--dry-run", "extra"]);
    });

    test("keeps arguments starting with hyphens even at index 0 or 1", () => {
      const filtered = filterOptionArguments(["--dry-run", "--minify"]);
      expect(filtered).toStrictEqual(["--dry-run", "--minify"]);
    });
  });

  describe("isSeparateConfigFlag", () => {
    test("returns true when arg is --config and nextArg is a valid non-flag path", () => {
      expect(isSeparateConfigFlag("--config", "accounts/my.yaml")).toBe(true);
    });

    test("returns false when arg is not --config or nextArg starts with hyphen or missing", () => {
      expect(isSeparateConfigFlag("--other", "accounts/my.yaml")).toBe(false);
      expect(isSeparateConfigFlag("--config", "--dry-run")).toBe(false);
      expect(isSeparateConfigFlag("--config", undefined)).toBe(false);
    });
  });

  describe("extractConfigOption", () => {
    test("extracts path from --config=value flag", () => {
      const result = extractConfigOption("--config=custom.yaml");
      expect(result).toStrictEqual({ path: "custom.yaml", consumedNext: false });
    });

    test("extracts path from separate --config flag and nextArg", () => {
      const result = extractConfigOption("--config", "next.yaml");
      expect(result).toStrictEqual({ path: "next.yaml", consumedNext: true });
    });

    test("returns consumedNext false when token is not a config flag", () => {
      const result = extractConfigOption("--dry-run", "something");
      expect(result).toStrictEqual({ consumedNext: false });
    });
  });

  describe("processArgumentToken", () => {
    test("returns configPath step when argument is a config option", () => {
      const step = processArgumentToken("--config=my.yaml");
      expect(step).toStrictEqual({ configPath: "my.yaml", consumedNext: false });
    });

    test("returns passThroughArgument step when argument is not a config option", () => {
      const step = processArgumentToken("--dry-run");
      expect(step).toStrictEqual({ passThroughArgument: "--dry-run", consumedNext: false });
    });

    test("returns empty step without passThroughArgument when argument is --config without target", () => {
      const step = processArgumentToken("--config");
      expect(step).toStrictEqual({ consumedNext: false });
    });
  });

  describe("appendPassThroughArgument", () => {
    test("appends defined argument to array immutably", () => {
      const initial: readonly string[] = ["--dry-run"];
      const updated = appendPassThroughArgument(initial, "--minify");
      expect(updated).toStrictEqual(["--dry-run", "--minify"]);
      expect(initial).toStrictEqual(["--dry-run"]);
    });

    test("returns original array unchanged when argumentToAdd is undefined", () => {
      const initial: readonly string[] = ["--dry-run"];
      const updated = appendPassThroughArgument(initial, undefined);
      expect(updated).toBe(initial);
    });
  });

  describe("applyTokenStep", () => {
    test("updates configPath when step contains configPath", () => {
      const accumulator = {
        configPath: "default.yaml",
        passThroughArguments: [] as readonly string[],
        consumedNext: false,
      };
      const updated = applyTokenStep({ configPath: "new.yaml", consumedNext: false }, accumulator);
      expect(updated.configPath).toBe("new.yaml");
      expect(updated.passThroughArguments).toStrictEqual([]);
    });

    test("appends to passThroughArguments when step contains passThroughArgument", () => {
      const accumulator = {
        configPath: "default.yaml",
        passThroughArguments: [] as readonly string[],
        consumedNext: false,
      };
      const updated = applyTokenStep(
        { passThroughArgument: "--minify", consumedNext: false },
        accumulator,
      );
      expect(updated.configPath).toBe("default.yaml");
      expect(updated.passThroughArguments).toStrictEqual(["--minify"]);
    });
  });

  describe("resetConsumedNext", () => {
    test("returns accumulator copy with consumedNext reset to false", () => {
      const initial = {
        configPath: "my.yaml",
        passThroughArguments: ["--dry-run"],
        consumedNext: true,
      };
      const reset = resetConsumedNext(initial);
      expect(reset).toStrictEqual({
        configPath: "my.yaml",
        passThroughArguments: ["--dry-run"],
        consumedNext: false,
      });
    });
  });

  describe("accumulateDeployTokens", () => {
    test("accumulates tokens into config path and pass-through args", () => {
      const result = accumulateDeployTokens([
        "--dry-run",
        "--config",
        "accounts/my.yaml",
        "--minify",
      ]);
      expect(result).toStrictEqual({
        configPath: "accounts/my.yaml",
        passThroughArguments: ["--dry-run", "--minify"],
      });
    });
  });

  describe("parseDeployArguments", () => {
    test("extracts --config=value and forwards other flags", () => {
      const commandLineArguments = ["node", "deploy.ts", "--config=accounts/my.yaml", "--dry-run"];
      const result = parseDeployArguments(commandLineArguments);
      expect(result.configPath).toBe("accounts/my.yaml");
      expect(result.passThroughArguments).toStrictEqual(["--dry-run"]);
    });

    test("extracts --config value and forwards other flags", () => {
      const commandLineArguments = [
        "node",
        "deploy.ts",
        "--dry-run",
        "--config",
        "accounts/my.yaml",
        "--minify",
      ];
      const result = parseDeployArguments(commandLineArguments);
      expect(result.configPath).toBe("accounts/my.yaml");
      expect(result.passThroughArguments).toStrictEqual(["--dry-run", "--minify"]);
    });

    test("throws an error explaining usage when --config flag is missing", () => {
      const commandLineArguments = ["node", "deploy.ts", "--dry-run"];
      expect(() => parseDeployArguments(commandLineArguments)).toThrow(
        /Missing required --config.*accounts\/<account>\.yaml/i,
      );
    });

    test("throws an error explaining usage when trailing --config lacks argument", () => {
      const commandLineArguments = ["node", "deploy.ts", "--config"];
      expect(() => parseDeployArguments(commandLineArguments)).toThrow(
        /Missing required --config.*accounts\/<account>\.yaml/i,
      );
    });

    test("refuses to deploy when configPath is config.example.yaml", () => {
      const commandLineArguments = ["node", "deploy.ts", "--config", "config.example.yaml"];
      expect(() => parseDeployArguments(commandLineArguments)).toThrow(
        /Cannot deploy using config\.example\.yaml/i,
      );
    });

    test("refuses to deploy when configPath is ./config.example.yaml", () => {
      const commandLineArguments = ["node", "deploy.ts", "--config=./config.example.yaml"];
      expect(() => parseDeployArguments(commandLineArguments)).toThrow(
        /Cannot deploy using config\.example\.yaml/i,
      );
    });
  });

  describe("parseDeployFlags", () => {
    test("returns default flags when no special options provided", () => {
      expect(parseDeployFlags([])).toStrictEqual({
        skipSecrets: false,
        secretsOnly: false,
        dryRun: false,
      });
    });

    test("parses --skip-secrets and --no-secrets", () => {
      expect(parseDeployFlags(["--skip-secrets"]).skipSecrets).toBe(true);
      expect(parseDeployFlags(["--no-secrets"]).skipSecrets).toBe(true);
    });

    test("parses --secrets-only and --dry-run", () => {
      expect(parseDeployFlags(["--secrets-only"]).secretsOnly).toBe(true);
      expect(parseDeployFlags(["--dry-run"]).dryRun).toBe(true);
    });
  });

  describe("filterDeployArguments", () => {
    test("removes custom secret-related flags while preserving standard wrangler arguments", () => {
      const filtered = filterDeployArguments([
        "--skip-secrets",
        "--dry-run",
        "--secrets-only",
        "--no-secrets",
        "--minify",
      ]);
      expect(filtered).toStrictEqual(["--dry-run", "--minify"]);
    });
  });
});
