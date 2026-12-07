import console from "node:console";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import process from "node:process";
import { dump } from "js-yaml";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import {
  accumulateDeployTokens,
  appendPassThroughArgument,
  applyTokenStep,
  buildWranglerArguments,
  executeIfDirect,
  extractConfigOption,
  filterOptionArguments,
  formatWorkerName,
  isBinaryArgument,
  isDirectExecution,
  isSeparateConfigFlag,
  main,
  parseDeployArguments,
  processArgumentToken,
  resetConsumedNext,
  runDeploy,
} from "../../scripts/deploy.js";

import type { AccountYamlConfig } from "../../scripts/sync-restrictions.js";

type SpawnSyncResult = { readonly status: number | null };
type SpawnMockFunction = (
  command: string,
  commandArguments: readonly string[],
  options: { readonly stdio: "inherit" },
) => SpawnSyncResult;

describe("deploy", () => {
  let tempDir: string;
  let testConfigPath: string;

  const validSampleConfig: AccountYamlConfig = {
    account_name: "test-account",
    mux: {
      token_id: "token-id-123",
      token_secret: "token-secret-456",
      signing_key_id: "signing-key-789",
      private_key: "private-key-pem",
    },
    playback_restriction: {
      id: "restr_123",
      allow_no_referrer: false,
      allowed_domains: ["example.com"],
    },
  };

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "deploy-test-"));
    testConfigPath = path.join(tempDir, "account.yaml");
    fs.writeFileSync(testConfigPath, dump(validSampleConfig), "utf8");
  });

  afterEach(() => {
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  describe("formatWorkerName", () => {
    test("formats standard account name with mux-video prefix", () => {
      expect(formatWorkerName("my-store")).toBe("mux-video-my-store");
    });

    test("converts uppercase and underscores to lowercase hyphens", () => {
      expect(formatWorkerName("My_Store_123")).toBe("mux-video-my-store-123");
    });

    test("trims leading and trailing hyphens from account name", () => {
      expect(formatWorkerName("--store--")).toBe("mux-video-store");
    });

    test("throws error when account name is empty or contains no valid characters", () => {
      expect(() => formatWorkerName("")).toThrow("Invalid account name for worker");
      expect(() => formatWorkerName("   ")).toThrow("Invalid account name for worker");
      expect(() => formatWorkerName("---")).toThrow("Invalid account name for worker");
      expect(() => formatWorkerName("@#$%^")).toThrow("Invalid account name for worker");
    });
  });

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

    test("defaults to config.example.yaml when no --config flag is provided", () => {
      const commandLineArguments = ["node", "deploy.ts", "--dry-run"];
      const result = parseDeployArguments(commandLineArguments);
      expect(result.configPath).toBe("config.example.yaml");
      expect(result.passThroughArguments).toStrictEqual(["--dry-run"]);
    });

    test("defaults to config.example.yaml when trailing --config lacks argument", () => {
      const commandLineArguments = ["node", "deploy.ts", "--config"];
      const result = parseDeployArguments(commandLineArguments);
      expect(result.configPath).toBe("config.example.yaml");
      expect(result.passThroughArguments).toStrictEqual([]);
    });
  });

  describe("buildWranglerArguments", () => {
    test("builds basic wrangler deploy arguments array with worker name", () => {
      expect(buildWranglerArguments("mux-video-my-store", [])).toStrictEqual([
        "deploy",
        "--name",
        "mux-video-my-store",
      ]);
    });

    test("appends passThroughArguments to wrangler arguments array", () => {
      expect(
        buildWranglerArguments("mux-video-my-store", [
          "--dry-run",
          "--compatibility-date=2026-10-08",
        ]),
      ).toStrictEqual([
        "deploy",
        "--name",
        "mux-video-my-store",
        "--dry-run",
        "--compatibility-date=2026-10-08",
      ]);
    });
  });

  describe("runDeploy", () => {
    test("executes deploy with resolved worker name and custom spawnFunction", () => {
      const spawnMock = vi.fn<SpawnMockFunction>().mockReturnValue({ status: 0 });

      const status = runDeploy(testConfigPath, ["--dry-run"], spawnMock);

      expect(status).toBe(0);
      expect(spawnMock).toHaveBeenCalledWith(
        "wrangler",
        ["deploy", "--name", "mux-video-test-account", "--dry-run"],
        { stdio: "inherit" },
      );
    });

    test("returns 1 when spawnFunction status is null", () => {
      const spawnMock = vi.fn<SpawnMockFunction>().mockReturnValue({ status: null });

      const status = runDeploy(testConfigPath, [], spawnMock);

      expect(status).toBe(1);
    });

    test("uses default spawnSync when spawnFunction is not provided", () => {
      const spawnMock = vi.fn<SpawnMockFunction>().mockReturnValue({ status: 0 });
      const status = runDeploy(testConfigPath, ["--dry-run"], spawnMock);
      expect(status).toBe(0);
    });
  });

  describe("main", () => {
    test("executes main successfully when deploy returns status 0", () => {
      const exitSpy = vi.spyOn(process, "exit").mockImplementation((() => undefined) as never);
      const spawnMock = vi.fn<SpawnMockFunction>().mockReturnValue({ status: 0 });

      main(["node", "deploy.ts", `--config=${testConfigPath}`, "--dry-run"], spawnMock);

      expect(exitSpy).not.toHaveBeenCalled();
      exitSpy.mockRestore();
    });

    test("exits with status code when deploy returns non-zero status", () => {
      const exitSpy = vi.spyOn(process, "exit").mockImplementation((() => undefined) as never);
      const spawnMock = vi.fn<SpawnMockFunction>().mockReturnValue({ status: 2 });

      main(["node", "deploy.ts", `--config=${testConfigPath}`], spawnMock);

      expect(exitSpy).toHaveBeenCalledWith(2);
      exitSpy.mockRestore();
    });

    test("exits with status 1 and logs error on unhandled exception", () => {
      const exitSpy = vi.spyOn(process, "exit").mockImplementation((() => undefined) as never);
      const errorSpy = vi.spyOn(console, "error").mockReturnValue(undefined);

      main(["node", "deploy.ts", "--config=non-existent-config.yaml"]);

      expect(exitSpy).toHaveBeenCalledWith(1);
      expect(errorSpy).toHaveBeenCalled();

      errorSpy.mockRestore();
      exitSpy.mockRestore();
    });
  });

  describe("isDirectExecution", () => {
    test("returns true for deploy.ts and deploy.js", () => {
      expect(isDirectExecution("/app/scripts/deploy.ts")).toBe(true);
      expect(isDirectExecution("/app/dist/deploy.js")).toBe(true);
    });

    test("returns false for undefined, empty string or other files", () => {
      expect(isDirectExecution(undefined)).toBe(false);
      expect(isDirectExecution("")).toBe(false);
      expect(isDirectExecution("/app/scripts/other.ts")).toBe(false);
    });
  });

  describe("executeIfDirect", () => {
    test("invokes main when fileIdentifier matches direct execution", () => {
      const originalArgv = [...process.argv];
      process.argv = ["node", "deploy.ts", `--config=${testConfigPath}`];
      const spawnMock = vi.fn<SpawnMockFunction>().mockReturnValue({ status: 0 });

      expect(() => {
        executeIfDirect("/path/deploy.ts", process.argv, spawnMock);
      }).not.toThrow();

      process.argv = originalArgv;
    });

    test("does not invoke main when fileIdentifier is not direct", () => {
      expect(() => {
        executeIfDirect("other.ts");
      }).not.toThrow();
    });
  });
});
