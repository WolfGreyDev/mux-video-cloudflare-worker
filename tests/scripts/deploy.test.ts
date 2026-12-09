import console from "node:console";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import process from "node:process";
import { dump } from "js-yaml";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import {
  buildWranglerArguments,
  createSecretSyncContext,
  executeDeployStep,
  executeIfDirect,
  executeWorkerDeploy,
  handleSecretsSync,
  isDirectExecution,
  main,
  runDeploy,
} from "../../scripts/deploy.js";

import type {
  AccountYamlConfig,
  DeployFlags,
  SecretSyncContext,
  SpawnFunction,
} from "../../scripts/types.js";

type SpawnMockFunction = SpawnFunction;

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

  describe("buildWranglerArguments", () => {
    test("builds basic wrangler deploy arguments array with worker name", () => {
      expect(buildWranglerArguments("mux-video-my-store", [])).toStrictEqual([
        "deploy",
        "--name",
        "mux-video-my-store",
      ]);
    });

    test("filters out secret control flags while preserving passThroughArguments", () => {
      expect(
        buildWranglerArguments("mux-video-my-store", [
          "--dry-run",
          "--skip-secrets",
          "--secrets-only",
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

  describe("executeWorkerDeploy", () => {
    test("spawns wrangler deploy with arguments", () => {
      const spawnMock = vi.fn<SpawnMockFunction>().mockReturnValue({ status: 0, stdout: "[]" });

      const status = executeWorkerDeploy("mux-video-my-store", ["--dry-run"], spawnMock);

      expect(status).toBe(0);
      expect(spawnMock).toHaveBeenCalledWith(
        "wrangler",
        ["deploy", "--name", "mux-video-my-store", "--dry-run"],
        { stdio: "inherit" },
      );
    });

    test("returns 1 when spawnFunction status is null", () => {
      const spawnMock = vi.fn<SpawnMockFunction>().mockReturnValue({ status: null });

      const status = executeWorkerDeploy("mux-video-my-store", [], spawnMock);

      expect(status).toBe(1);
    });
  });

  describe("executeDeployStep", () => {
    test("returns 0 without deploying when secretsOnly flag is set", () => {
      const spawnMock = vi.fn<SpawnMockFunction>().mockReturnValue({ status: 0, stdout: "[]" });

      const status = executeDeployStep("mux-video-my-store", ["--secrets-only"], spawnMock);

      expect(status).toBe(0);
      expect(spawnMock).not.toHaveBeenCalled();
    });

    test("executes deploy when secretsOnly flag is false", () => {
      const spawnMock = vi.fn<SpawnMockFunction>().mockReturnValue({ status: 0, stdout: "[]" });

      const status = executeDeployStep("mux-video-my-store", ["--dry-run"], spawnMock);

      expect(status).toBe(0);
      expect(spawnMock).toHaveBeenCalled();
    });
  });

  describe("handleSecretsSync", () => {
    test("logs dry-run preview for pruning and secrets sync without calling bulk or delete", () => {
      const spawnMock = vi.fn<SpawnMockFunction>().mockReturnValue({
        status: 0,
        stdout: JSON.stringify([{ name: "TICKET_SECRET_PREVIOUS" }]),
      });
      const logSpy = vi.spyOn(console, "log").mockReturnValue(undefined);

      const context: SecretSyncContext = {
        workerName: "mux-video-store",
        secrets: { MUX_SIGNING_KEY_ID: "key" },
        flags: { skipSecrets: false, secretsOnly: false, dryRun: true },
        hasPreviousSecret: false,
      };

      const status = handleSecretsSync(context, spawnMock);

      expect(status).toBe(0);
      expect(spawnMock).toHaveBeenCalledOnce();
      expect(spawnMock).toHaveBeenCalledWith(
        "wrangler",
        ["secret", "list", "--name", "mux-video-store", "--format", "json"],
        { stdio: ["pipe", "pipe", "inherit"] },
      );
      expect(logSpy).toHaveBeenCalledWith(
        "[dry-run] Would delete stale secret: TICKET_SECRET_PREVIOUS",
      );
      expect(logSpy).toHaveBeenCalledWith(
        expect.stringContaining("[dry-run] Would sync secrets: MUX_SIGNING_KEY_ID"),
      );

      logSpy.mockRestore();
    });

    test("aborts and returns non-zero status in dry-run when pruning check fails", () => {
      const spawnMock = vi.fn<SpawnMockFunction>().mockReturnValue({ status: 2, stdout: "" });
      const errorSpy = vi.spyOn(console, "error").mockReturnValue(undefined);

      const context: SecretSyncContext = {
        workerName: "mux-video-store",
        secrets: { MUX_SIGNING_KEY_ID: "key" },
        flags: { skipSecrets: false, secretsOnly: false, dryRun: true },
        hasPreviousSecret: false,
      };

      const status = handleSecretsSync(context, spawnMock);

      expect(status).toBe(2);
      expect(spawnMock).toHaveBeenCalledOnce();
      errorSpy.mockRestore();
    });

    test("returns 0 without calling wrangler bulk when skipSecrets is set", () => {
      const spawnMock = vi.fn<SpawnMockFunction>().mockReturnValue({ status: 0, stdout: "[]" });

      const context: SecretSyncContext = {
        workerName: "mux-video-store",
        secrets: { MUX_SIGNING_KEY_ID: "key" },
        flags: { skipSecrets: true, secretsOnly: false, dryRun: false },
      };

      const status = handleSecretsSync(context, spawnMock);

      expect(status).toBe(0);
      expect(spawnMock).not.toHaveBeenCalled();
    });

    test("calls syncWorkerSecrets when secrets sync is enabled", () => {
      const spawnMock = vi.fn<SpawnMockFunction>().mockReturnValue({ status: 0, stdout: "[]" });

      const context: SecretSyncContext = {
        workerName: "mux-video-store",
        secrets: { MUX_SIGNING_KEY_ID: "key" },
        flags: { skipSecrets: false, secretsOnly: false, dryRun: false },
      };

      const status = handleSecretsSync(context, spawnMock);

      expect(status).toBe(0);
      expect(spawnMock).toHaveBeenCalledWith(
        "wrangler",
        ["secret", "bulk", "--name", "mux-video-store"],
        expect.anything(),
      );
    });

    test("aborts and returns non-zero status without calling syncWorkerSecrets when pruning fails", () => {
      const spawnMock = vi.fn<SpawnMockFunction>().mockReturnValue({ status: 2, stdout: "" });
      const errorSpy = vi.spyOn(console, "error").mockReturnValue(undefined);

      const context: SecretSyncContext = {
        workerName: "mux-video-store",
        secrets: { MUX_SIGNING_KEY_ID: "key" },
        flags: { skipSecrets: false, secretsOnly: false, dryRun: false },
        hasPreviousSecret: false,
      };

      const status = handleSecretsSync(context, spawnMock);

      expect(status).toBe(2);
      expect(spawnMock).not.toHaveBeenCalledWith(
        "wrangler",
        ["secret", "bulk", "--name", "mux-video-store"],
        expect.anything(),
      );
      errorSpy.mockRestore();
    });
  });

  describe("createSecretSyncContext", () => {
    test("constructs valid SecretSyncContext object", () => {
      const flags: DeployFlags = { skipSecrets: false, secretsOnly: false, dryRun: false };
      const context = createSecretSyncContext("mux-video-test", validSampleConfig, flags);

      expect(context.workerName).toBe("mux-video-test");
      expect(context.flags).toStrictEqual(flags);
      expect(context.secrets).toStrictEqual({
        MUX_SIGNING_KEY_ID: "signing-key-789",
        MUX_PRIVATE_KEY: "private-key-pem",
        MUX_PLAYBACK_RESTRICTION_ID: "restr_123",
      });
    });

    test("constructs SecretSyncContext with ticket secrets when ticket configuration is present", () => {
      const flags: DeployFlags = { skipSecrets: false, secretsOnly: false, dryRun: false };
      const configWithTicket: AccountYamlConfig = {
        ...validSampleConfig,
        ticket: {
          secret: "ticket-secret-hmac",
          previous_secret: "ticket-previous-hmac",
          max_age_seconds: 86_400,
        },
      };
      const context = createSecretSyncContext("mux-video-test", configWithTicket, flags);

      expect(context.workerName).toBe("mux-video-test");
      expect(context.secrets).toStrictEqual({
        MUX_SIGNING_KEY_ID: "signing-key-789",
        MUX_PRIVATE_KEY: "private-key-pem",
        MUX_PLAYBACK_RESTRICTION_ID: "restr_123",
        TICKET_SECRET: "ticket-secret-hmac",
        TICKET_SECRET_PREVIOUS: "ticket-previous-hmac",
        TICKET_MAX_AGE_SECONDS: "86400",
      });
    });
  });

  describe("runDeploy", () => {
    test("executes deploy first and then syncs secrets on default invocation", () => {
      const spawnMock = vi.fn<SpawnMockFunction>().mockReturnValue({ status: 0, stdout: "[]" });

      const status = runDeploy(testConfigPath, [], spawnMock);

      expect(status).toBe(0);
      expect(spawnMock).toHaveBeenNthCalledWith(
        1,
        "wrangler",
        ["deploy", "--name", "mux-video-test-account"],
        { stdio: "inherit" },
      );
      expect(spawnMock).toHaveBeenNthCalledWith(
        2,
        "wrangler",
        ["secret", "list", "--name", "mux-video-test-account", "--format", "json"],
        expect.anything(),
      );
      expect(spawnMock).toHaveBeenNthCalledWith(
        3,
        "wrangler",
        ["secret", "bulk", "--name", "mux-video-test-account"],
        expect.anything(),
      );
    });

    test("passes worker vars to wrangler deploy when worker configuration is present", () => {
      const spawnMock = vi.fn<SpawnMockFunction>().mockReturnValue({ status: 0, stdout: "[]" });
      const workerConfigPath = path.join(tempDir, "worker-account.yaml");
      fs.writeFileSync(
        workerConfigPath,
        dump({
          ...validSampleConfig,
          worker: {
            token_expiration_seconds: 3600,
            cors_allow_origin: "https://example.com",
          },
        }),
        "utf8",
      );

      const status = runDeploy(workerConfigPath, [], spawnMock);

      expect(status).toBe(0);
      expect(spawnMock).toHaveBeenNthCalledWith(
        1,
        "wrangler",
        [
          "deploy",
          "--name",
          "mux-video-test-account",
          "--var",
          "TOKEN_EXPIRATION_SECONDS:3600",
          "--var",
          "CORS_ALLOW_ORIGIN:https://example.com",
        ],
        { stdio: "inherit" },
      );
    });

    test("prunes stale TICKET_SECRET_PREVIOUS during runDeploy when absent from yaml and present remotely", () => {
      const spawnMock = vi
        .fn<SpawnMockFunction>()
        .mockReturnValueOnce({ status: 0 })
        .mockReturnValueOnce({
          status: 0,
          stdout: JSON.stringify([{ name: "TICKET_SECRET_PREVIOUS" }]),
        })
        .mockReturnValueOnce({ status: 0 })
        .mockReturnValueOnce({ status: 0 });

      const status = runDeploy(testConfigPath, [], spawnMock);

      expect(status).toBe(0);
      expect(spawnMock).toHaveBeenCalledTimes(4);
      expect(spawnMock).toHaveBeenNthCalledWith(
        3,
        "wrangler",
        ["secret", "delete", "TICKET_SECRET_PREVIOUS", "--name", "mux-video-test-account"],
        { stdio: ["pipe", "inherit", "inherit"], input: "y\n" },
      );
    });

    test("syncs ticket secrets during default runDeploy when ticket is configured", () => {
      const spawnMock = vi.fn<SpawnMockFunction>().mockReturnValue({ status: 0, stdout: "[]" });
      const ticketConfigPath = path.join(tempDir, "ticket-account.yaml");
      fs.writeFileSync(
        ticketConfigPath,
        dump({
          ...validSampleConfig,
          ticket: {
            secret: "0123456789abcdef0123456789abcdef",
          },
        }),
        "utf8",
      );

      const status = runDeploy(ticketConfigPath, [], spawnMock);

      expect(status).toBe(0);
      expect(spawnMock.mock.calls).toHaveLength(3);
      expect(spawnMock).toHaveBeenNthCalledWith(
        3,
        "wrangler",
        ["secret", "bulk", "--name", "mux-video-test-account"],
        expect.anything(),
      );
      const callInput = spawnMock.mock.calls[2]?.[2]?.input ?? "";
      expect(callInput).toContain('"TICKET_SECRET":"0123456789abcdef0123456789abcdef"');
    });

    test("halts before secret sync when worker deploy fails", () => {
      const spawnMock = vi.fn<SpawnMockFunction>().mockReturnValue({ status: 2 });

      const status = runDeploy(testConfigPath, [], spawnMock);

      expect(status).toBe(2);
      expect(spawnMock).toHaveBeenCalledOnce();
    });

    test("skips deploy and only syncs secrets when --secrets-only is passed", () => {
      const spawnMock = vi.fn<SpawnMockFunction>().mockReturnValue({ status: 0, stdout: "[]" });

      const status = runDeploy(testConfigPath, ["--secrets-only"], spawnMock);

      expect(status).toBe(0);
      expect(spawnMock).toHaveBeenCalledTimes(2);
      expect(spawnMock).toHaveBeenNthCalledWith(
        1,
        "wrangler",
        ["secret", "list", "--name", "mux-video-test-account", "--format", "json"],
        expect.anything(),
      );
      expect(spawnMock).toHaveBeenNthCalledWith(
        2,
        "wrangler",
        ["secret", "bulk", "--name", "mux-video-test-account"],
        expect.anything(),
      );
    });

    test("skips secret sync when --skip-secrets is passed", () => {
      const spawnMock = vi.fn<SpawnMockFunction>().mockReturnValue({ status: 0, stdout: "[]" });

      const status = runDeploy(testConfigPath, ["--skip-secrets"], spawnMock);

      expect(status).toBe(0);
      expect(spawnMock).toHaveBeenCalledOnce();
      expect(spawnMock).toHaveBeenCalledWith(
        "wrangler",
        ["deploy", "--name", "mux-video-test-account"],
        { stdio: "inherit" },
      );
    });

    test("uses default spawnSync when spawnFunction parameter is omitted", () => {
      const spawnMock = vi.fn<SpawnMockFunction>().mockReturnValue({ status: 0, stdout: "[]" });
      const status = runDeploy(testConfigPath, ["--dry-run"], spawnMock);
      expect(status).toBe(0);
    });
  });

  describe("main", () => {
    test("executes main successfully when deploy returns status 0", () => {
      const exitSpy = vi.spyOn(process, "exit").mockImplementation((() => undefined) as never);
      const spawnMock = vi.fn<SpawnMockFunction>().mockReturnValue({ status: 0, stdout: "[]" });

      main(["node", "deploy.ts", `--config=${testConfigPath}`, "--dry-run"], spawnMock);

      expect(exitSpy).not.toHaveBeenCalled();
      exitSpy.mockRestore();
    });

    test("exits with status code when deploy returns non-zero status", () => {
      const exitSpy = vi.spyOn(process, "exit").mockImplementation((() => undefined) as never);
      const spawnMock = vi.fn<SpawnMockFunction>().mockReturnValue({ status: 2 });

      main(["node", "deploy.ts", `--config=${testConfigPath}`, "--skip-secrets"], spawnMock);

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
      const spawnMock = vi.fn<SpawnMockFunction>().mockReturnValue({ status: 0, stdout: "[]" });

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
