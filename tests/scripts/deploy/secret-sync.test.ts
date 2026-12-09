import console from "node:console";
import { describe, expect, test, vi } from "vitest";

import {
  buildWranglerSecretBulkArguments,
  buildWranglerSecretDeleteArguments,
  buildWranglerSecretListArguments,
  extractWorkerSecrets,
  formatSecretKeysSummary,
  listWorkerSecretNames,
  parseWorkerSecretNames,
  pruneStalePreviousSecret,
  shouldDeployWorker,
  shouldSyncSecrets,
  syncWorkerSecrets,
} from "../../../scripts/deploy/secret-sync.js";
import type { AccountYamlConfig, SecretSyncContext } from "../../../scripts/types.js";

type SpawnSyncResult = { readonly status: number | null; readonly stdout?: unknown };
type SpawnMockFunction = (
  command: string,
  commandArguments: readonly string[],
  options?: {
    readonly stdio?:
      | "inherit"
      | readonly ["pipe", "inherit", "inherit"]
      | readonly ["pipe", "pipe", "inherit"];
    readonly input?: string;
  },
) => SpawnSyncResult;

describe("secret-sync", () => {
  const sampleConfig: AccountYamlConfig = {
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

  describe("extractWorkerSecrets", () => {
    test("extracts required mux credentials and restriction ID when present", () => {
      const secrets = extractWorkerSecrets(sampleConfig);
      expect(secrets).toStrictEqual({
        MUX_SIGNING_KEY_ID: "signing-key-789",
        MUX_PRIVATE_KEY: "private-key-pem",
        MUX_PLAYBACK_RESTRICTION_ID: "restr_123",
      });
    });

    test("omits MUX_PLAYBACK_RESTRICTION_ID when restriction id is empty or omitted", () => {
      const withoutRestriction: AccountYamlConfig = {
        ...sampleConfig,
        playback_restriction: {
          ...sampleConfig.playback_restriction,
          id: "",
        },
      };
      const secrets = extractWorkerSecrets(withoutRestriction);
      expect(secrets).toStrictEqual({
        MUX_SIGNING_KEY_ID: "signing-key-789",
        MUX_PRIVATE_KEY: "private-key-pem",
      });
    });

    test("extracts ticket secret, previous secret, and numeric max_age_seconds", () => {
      const withTicket: AccountYamlConfig = {
        ...sampleConfig,
        ticket: {
          secret: "ticket-secret-123",
          previous_secret: "ticket-previous-456",
          max_age_seconds: 86_400,
        },
      };
      const secrets = extractWorkerSecrets(withTicket);
      expect(secrets).toStrictEqual({
        MUX_SIGNING_KEY_ID: "signing-key-789",
        MUX_PRIVATE_KEY: "private-key-pem",
        MUX_PLAYBACK_RESTRICTION_ID: "restr_123",
        TICKET_SECRET: "ticket-secret-123",
        TICKET_SECRET_PREVIOUS: "ticket-previous-456",
        TICKET_MAX_AGE_SECONDS: "86400",
      });
    });

    test("extracts ticket secret and string max_age_seconds while omitting empty previous_secret", () => {
      const withTicket: AccountYamlConfig = {
        ...sampleConfig,
        ticket: {
          secret: "ticket-secret-123",
          previous_secret: "",
          max_age_seconds: "3600",
        },
      };
      const secrets = extractWorkerSecrets(withTicket);
      expect(secrets).toStrictEqual({
        MUX_SIGNING_KEY_ID: "signing-key-789",
        MUX_PRIVATE_KEY: "private-key-pem",
        MUX_PLAYBACK_RESTRICTION_ID: "restr_123",
        TICKET_SECRET: "ticket-secret-123",
        TICKET_MAX_AGE_SECONDS: "3600",
      });
    });

    test("extracts ticket secret when previous_secret and max_age_seconds are omitted", () => {
      const withTicket: AccountYamlConfig = {
        ...sampleConfig,
        ticket: {
          secret: "ticket-secret-only",
        },
      };
      const secrets = extractWorkerSecrets(withTicket);
      expect(secrets).toStrictEqual({
        MUX_SIGNING_KEY_ID: "signing-key-789",
        MUX_PRIVATE_KEY: "private-key-pem",
        MUX_PLAYBACK_RESTRICTION_ID: "restr_123",
        TICKET_SECRET: "ticket-secret-only",
      });
    });

    test("omits TICKET_MAX_AGE_SECONDS when max_age_seconds is empty string or whitespace", () => {
      const withTicket: AccountYamlConfig = {
        ...sampleConfig,
        ticket: {
          secret: "ticket-secret-only",
          max_age_seconds: "   ",
        },
      };
      const secrets = extractWorkerSecrets(withTicket);
      expect(secrets).toStrictEqual({
        MUX_SIGNING_KEY_ID: "signing-key-789",
        MUX_PRIVATE_KEY: "private-key-pem",
        MUX_PLAYBACK_RESTRICTION_ID: "restr_123",
        TICKET_SECRET: "ticket-secret-only",
      });
    });
  });

  describe("formatSecretKeysSummary", () => {
    test("returns sorted list of secret keys for summary display", () => {
      const summary = formatSecretKeysSummary({
        MUX_PRIVATE_KEY: "key",
        MUX_SIGNING_KEY_ID: "id",
        MUX_PLAYBACK_RESTRICTION_ID: "restr",
      });
      expect(summary).toStrictEqual([
        "MUX_PLAYBACK_RESTRICTION_ID",
        "MUX_PRIVATE_KEY",
        "MUX_SIGNING_KEY_ID",
      ]);
    });

    test("returns sorted list including ticket keys", () => {
      const summary = formatSecretKeysSummary({
        TICKET_MAX_AGE_SECONDS: "86400",
        MUX_SIGNING_KEY_ID: "id",
        TICKET_SECRET: "secret",
        MUX_PRIVATE_KEY: "key",
        TICKET_SECRET_PREVIOUS: "prev",
      });
      expect(summary).toStrictEqual([
        "MUX_PRIVATE_KEY",
        "MUX_SIGNING_KEY_ID",
        "TICKET_MAX_AGE_SECONDS",
        "TICKET_SECRET",
        "TICKET_SECRET_PREVIOUS",
      ]);
    });
  });

  describe("buildWranglerSecretBulkArguments", () => {
    test("builds secret bulk arguments with worker name", () => {
      const args = buildWranglerSecretBulkArguments("mux-video-test-account");
      expect(args).toStrictEqual(["secret", "bulk", "--name", "mux-video-test-account"]);
    });
  });

  describe("buildWranglerSecretListArguments", () => {
    test("builds secret list arguments with worker name and format json", () => {
      const args = buildWranglerSecretListArguments("mux-video-test-account");
      expect(args).toStrictEqual([
        "secret",
        "list",
        "--name",
        "mux-video-test-account",
        "--format",
        "json",
      ]);
    });
  });

  describe("buildWranglerSecretDeleteArguments", () => {
    test("builds secret delete arguments with secret name and worker name", () => {
      const args = buildWranglerSecretDeleteArguments(
        "mux-video-test-account",
        "TICKET_SECRET_PREVIOUS",
      );
      expect(args).toStrictEqual([
        "secret",
        "delete",
        "TICKET_SECRET_PREVIOUS",
        "--name",
        "mux-video-test-account",
      ]);
    });
  });

  describe("parseWorkerSecretNames", () => {
    test("parses valid JSON array of secret objects", () => {
      const json = JSON.stringify([
        { name: "MUX_SIGNING_KEY_ID" },
        { name: "TICKET_SECRET_PREVIOUS" },
      ]);
      expect(parseWorkerSecretNames(json)).toStrictEqual([
        "MUX_SIGNING_KEY_ID",
        "TICKET_SECRET_PREVIOUS",
      ]);
    });

    test("handles empty array JSON cleanly", () => {
      expect(parseWorkerSecretNames("[]")).toStrictEqual([]);
    });

    test("handles Uint8Array stdout safely", () => {
      const json = JSON.stringify([{ name: "TICKET_SECRET" }]);
      const encoded = new TextEncoder().encode(json);
      expect(parseWorkerSecretNames(encoded)).toStrictEqual(["TICKET_SECRET"]);
    });

    test("returns null for invalid or non-array inputs", () => {
      expect(parseWorkerSecretNames(undefined)).toBeNull();
      expect(parseWorkerSecretNames("")).toBeNull();
      expect(parseWorkerSecretNames("   ")).toBeNull();
      expect(parseWorkerSecretNames("not-json")).toBeNull();
      expect(parseWorkerSecretNames('{"name": "single"}')).toBeNull();
    });

    test("filters out items that do not match secret list item schema", () => {
      const json = JSON.stringify([{ invalid: 123 }, { name: "VALID_SECRET" }]);
      expect(parseWorkerSecretNames(json)).toStrictEqual(["VALID_SECRET"]);
    });
  });

  describe("listWorkerSecretNames", () => {
    test("executes wrangler secret list and parses returned names on success", () => {
      const spawnMock = vi.fn<SpawnMockFunction>().mockReturnValue({
        status: 0,
        stdout: JSON.stringify([{ name: "SECRET_A" }, { name: "SECRET_B" }]),
      });
      const result = listWorkerSecretNames("mux-video-store", spawnMock);
      expect(result).toStrictEqual({
        success: true,
        names: ["SECRET_A", "SECRET_B"],
      });
      expect(spawnMock).toHaveBeenCalledWith(
        "wrangler",
        ["secret", "list", "--name", "mux-video-store", "--format", "json"],
        { stdio: ["pipe", "pipe", "inherit"] },
      );
    });

    test("logs error and returns failure when wrangler secret list exits non-zero", () => {
      const errorSpy = vi.spyOn(console, "error").mockReturnValue(undefined);
      const spawnMock = vi.fn<SpawnMockFunction>().mockReturnValue({
        status: 2,
        stdout: "[]",
      });
      const result = listWorkerSecretNames("mux-video-store", spawnMock);
      expect(result).toStrictEqual({ success: false, status: 2 });
      expect(errorSpy).toHaveBeenCalledWith(
        "Failed to list worker secrets for mux-video-store (exit status: 2)",
      );
      errorSpy.mockRestore();
    });

    test("logs error and returns status 1 when wrangler secret list exits with null status", () => {
      const errorSpy = vi.spyOn(console, "error").mockReturnValue(undefined);
      const spawnMock = vi.fn<SpawnMockFunction>().mockReturnValue({
        status: null,
        stdout: "[]",
      });
      const result = listWorkerSecretNames("mux-video-store", spawnMock);
      expect(result).toStrictEqual({ success: false, status: 1 });
      expect(errorSpy).toHaveBeenCalledWith(
        "Failed to list worker secrets for mux-video-store (exit status: 1)",
      );
      errorSpy.mockRestore();
    });

    test("logs error and returns status 1 when wrangler secret list stdout cannot be parsed", () => {
      const errorSpy = vi.spyOn(console, "error").mockReturnValue(undefined);
      const spawnMock = vi.fn<SpawnMockFunction>().mockReturnValue({
        status: 0,
        stdout: "not-json-content",
      });
      const result = listWorkerSecretNames("mux-video-store", spawnMock);
      expect(result).toStrictEqual({ success: false, status: 1 });
      expect(errorSpy).toHaveBeenCalledWith(
        "Failed to parse worker secrets list for mux-video-store",
      );
      errorSpy.mockRestore();
    });
  });

  describe("pruneStalePreviousSecret", () => {
    test("returns 0 and does not list secrets when hasPreviousSecret is true", () => {
      const spawnMock = vi.fn<SpawnMockFunction>();
      const context: SecretSyncContext = {
        workerName: "mux-video-store",
        secrets: {},
        flags: { skipSecrets: false, secretsOnly: false, dryRun: false },
        hasPreviousSecret: true,
      };
      const result = pruneStalePreviousSecret(context, spawnMock);
      expect(result).toBe(0);
      expect(spawnMock).not.toHaveBeenCalled();
    });

    test("returns 0 and does not list secrets when skipSecrets is true", () => {
      const spawnMock = vi.fn<SpawnMockFunction>();
      const context: SecretSyncContext = {
        workerName: "mux-video-store",
        secrets: {},
        flags: { skipSecrets: true, secretsOnly: false, dryRun: false },
        hasPreviousSecret: false,
      };
      const result = pruneStalePreviousSecret(context, spawnMock);
      expect(result).toBe(0);
      expect(spawnMock).not.toHaveBeenCalled();
    });

    test("aborts and returns non-zero status when listing remote secrets fails", () => {
      const spawnMock = vi.fn<SpawnMockFunction>().mockReturnValue({
        status: 2,
        stdout: "",
      });
      const errorSpy = vi.spyOn(console, "error").mockReturnValue(undefined);
      const context: SecretSyncContext = {
        workerName: "mux-video-store",
        secrets: {},
        flags: { skipSecrets: false, secretsOnly: false, dryRun: false },
        hasPreviousSecret: false,
      };
      const result = pruneStalePreviousSecret(context, spawnMock);
      expect(result).toBe(2);
      expect(spawnMock).toHaveBeenCalledOnce();
      errorSpy.mockRestore();
    });

    test("does nothing when remote worker does not contain TICKET_SECRET_PREVIOUS", () => {
      const spawnMock = vi.fn<SpawnMockFunction>().mockReturnValue({
        status: 0,
        stdout: JSON.stringify([{ name: "MUX_SIGNING_KEY_ID" }]),
      });
      const context: SecretSyncContext = {
        workerName: "mux-video-store",
        secrets: {},
        flags: { skipSecrets: false, secretsOnly: false, dryRun: false },
        hasPreviousSecret: false,
      };
      const result = pruneStalePreviousSecret(context, spawnMock);
      expect(result).toBe(0);
      expect(spawnMock).toHaveBeenCalledOnce();
    });

    test("logs dry-run preview and does not delete when dryRun is true", () => {
      const spawnMock = vi.fn<SpawnMockFunction>().mockReturnValue({
        status: 0,
        stdout: JSON.stringify([{ name: "TICKET_SECRET_PREVIOUS" }]),
      });
      const logSpy = vi.spyOn(console, "log").mockReturnValue(undefined);
      const context: SecretSyncContext = {
        workerName: "mux-video-store",
        secrets: {},
        flags: { skipSecrets: false, secretsOnly: false, dryRun: true },
        hasPreviousSecret: false,
      };
      const result = pruneStalePreviousSecret(context, spawnMock);
      expect(result).toBe(0);
      expect(logSpy).toHaveBeenCalledWith(
        "[dry-run] Would delete stale secret: TICKET_SECRET_PREVIOUS",
      );
      expect(spawnMock).toHaveBeenCalledOnce();
      logSpy.mockRestore();
    });

    test("executes secret delete non-interactively and logs confirmation when stale secret exists remotely", () => {
      const spawnMock = vi
        .fn<SpawnMockFunction>()
        .mockReturnValueOnce({
          status: 0,
          stdout: JSON.stringify([{ name: "TICKET_SECRET_PREVIOUS" }]),
        })
        .mockReturnValueOnce({ status: 0 });
      const logSpy = vi.spyOn(console, "log").mockReturnValue(undefined);
      const errorSpy = vi.spyOn(console, "error").mockReturnValue(undefined);
      const context: SecretSyncContext = {
        workerName: "mux-video-store",
        secrets: {},
        flags: { skipSecrets: false, secretsOnly: false, dryRun: false },
        hasPreviousSecret: false,
      };
      const result = pruneStalePreviousSecret(context, spawnMock);
      expect(result).toBe(0);
      expect(spawnMock).toHaveBeenCalledTimes(2);
      expect(spawnMock).toHaveBeenNthCalledWith(
        2,
        "wrangler",
        ["secret", "delete", "TICKET_SECRET_PREVIOUS", "--name", "mux-video-store"],
        { stdio: ["pipe", "inherit", "inherit"], input: "y\n" },
      );
      expect(logSpy).toHaveBeenCalledWith("Deleted stale secret: TICKET_SECRET_PREVIOUS");
      expect(errorSpy).not.toHaveBeenCalled();
      logSpy.mockRestore();
      errorSpy.mockRestore();
    });

    test("logs error and returns 1 when secret delete status is non-zero", () => {
      const spawnMock = vi
        .fn<SpawnMockFunction>()
        .mockReturnValueOnce({
          status: 0,
          stdout: JSON.stringify([{ name: "TICKET_SECRET_PREVIOUS" }]),
        })
        .mockReturnValueOnce({ status: 1 });
      const logSpy = vi.spyOn(console, "log").mockReturnValue(undefined);
      const errorSpy = vi.spyOn(console, "error").mockReturnValue(undefined);
      const context: SecretSyncContext = {
        workerName: "mux-video-store",
        secrets: {},
        flags: { skipSecrets: false, secretsOnly: false, dryRun: false },
        hasPreviousSecret: false,
      };
      const result = pruneStalePreviousSecret(context, spawnMock);
      expect(result).toBe(1);
      expect(errorSpy).toHaveBeenCalledWith(
        "Failed to delete stale secret TICKET_SECRET_PREVIOUS (exit status: 1)",
      );
      expect(logSpy).not.toHaveBeenCalledWith(
        expect.stringContaining("Deleted stale secret: TICKET_SECRET_PREVIOUS"),
      );
      logSpy.mockRestore();
      errorSpy.mockRestore();
    });

    test("logs error and returns 1 when secret delete status is null", () => {
      const spawnMock = vi
        .fn<SpawnMockFunction>()
        .mockReturnValueOnce({
          status: 0,
          stdout: JSON.stringify([{ name: "TICKET_SECRET_PREVIOUS" }]),
        })
        .mockReturnValueOnce({ status: null });
      const logSpy = vi.spyOn(console, "log").mockReturnValue(undefined);
      const errorSpy = vi.spyOn(console, "error").mockReturnValue(undefined);
      const context: SecretSyncContext = {
        workerName: "mux-video-store",
        secrets: {},
        flags: { skipSecrets: false, secretsOnly: false, dryRun: false },
        hasPreviousSecret: false,
      };
      const result = pruneStalePreviousSecret(context, spawnMock);
      expect(result).toBe(1);
      expect(errorSpy).toHaveBeenCalledWith(
        "Failed to delete stale secret TICKET_SECRET_PREVIOUS (exit status: 1)",
      );
      expect(logSpy).not.toHaveBeenCalledWith(
        expect.stringContaining("Deleted stale secret: TICKET_SECRET_PREVIOUS"),
      );
      logSpy.mockRestore();
      errorSpy.mockRestore();
    });
  });

  describe("shouldDeployWorker", () => {
    test("returns false when secretsOnly is true", () => {
      expect(shouldDeployWorker({ skipSecrets: false, secretsOnly: true, dryRun: false })).toBe(
        false,
      );
    });

    test("returns true when secretsOnly is false", () => {
      expect(shouldDeployWorker({ skipSecrets: false, secretsOnly: false, dryRun: false })).toBe(
        true,
      );
    });
  });

  describe("shouldSyncSecrets", () => {
    test("returns false when skipSecrets or dryRun is true", () => {
      expect(shouldSyncSecrets({ skipSecrets: true, secretsOnly: false, dryRun: false })).toBe(
        false,
      );
      expect(shouldSyncSecrets({ skipSecrets: false, secretsOnly: false, dryRun: true })).toBe(
        false,
      );
    });

    test("returns true when skipSecrets and dryRun are false", () => {
      expect(shouldSyncSecrets({ skipSecrets: false, secretsOnly: true, dryRun: false })).toBe(
        true,
      );
      expect(shouldSyncSecrets({ skipSecrets: false, secretsOnly: false, dryRun: false })).toBe(
        true,
      );
    });
  });

  describe("syncWorkerSecrets", () => {
    test("invokes wrangler secret bulk with json payload on stdin", () => {
      const spawnMock = vi.fn<SpawnMockFunction>().mockReturnValue({ status: 0 });
      const secrets = { KEY: "value" };

      const status = syncWorkerSecrets("mux-video-store", secrets, spawnMock);

      expect(status).toBe(0);
      expect(spawnMock).toHaveBeenCalledWith(
        "wrangler",
        ["secret", "bulk", "--name", "mux-video-store"],
        { stdio: ["pipe", "inherit", "inherit"], input: JSON.stringify(secrets) },
      );
    });

    test("returns 1 when spawnFunction status is null", () => {
      const spawnMock = vi.fn<SpawnMockFunction>().mockReturnValue({ status: null });
      const status = syncWorkerSecrets("mux-video-store", {}, spawnMock);
      expect(status).toBe(1);
    });

    test("uses default spawnSync when spawnFunction is provided", () => {
      const spawnMock = vi.fn<SpawnMockFunction>().mockReturnValue({ status: 0 });
      const status = syncWorkerSecrets("mux-video-store", {}, spawnMock);
      expect(status).toBe(0);
    });
  });
});
