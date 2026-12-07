import { describe, expect, test, vi } from "vitest";

import {
  buildWranglerSecretBulkArguments,
  extractWorkerSecrets,
  formatSecretKeysSummary,
  shouldDeployWorker,
  shouldSyncSecrets,
  syncWorkerSecrets,
} from "../../../scripts/deploy/secret-sync.js";
import type { AccountYamlConfig } from "../../../scripts/types.js";

type SpawnSyncResult = { readonly status: number | null };
type SpawnMockFunction = (
  command: string,
  commandArguments: readonly string[],
  options: {
    readonly stdio: "inherit" | readonly ["pipe", "inherit", "inherit"];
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
