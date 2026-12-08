import { describe, expect, test } from "vitest";

import {
  AccountMuxConfigSchema,
  AccountPlaybackRestrictionConfigSchema,
  AccountTicketConfigSchema,
  AccountWorkerConfigSchema,
  AccountYamlConfigSchema,
  DeployAccumulatorSchema,
  DeployFlagsSchema,
  ExtractedConfigOptionSchema,
  ParsedDeployArgumentsSchema,
  SecretSyncContextSchema,
  SpawnSyncResultSchema,
  TokenStepResultSchema,
  WorkerSecretsRecordSchema,
} from "../../scripts/types.js";
import type {
  AccountMuxConfig,
  AccountPlaybackRestrictionConfig,
  AccountTicketConfig,
  AccountWorkerConfig,
  AccountYamlConfig,
  DeployAccumulator,
  DeployFlags,
  ExtractedConfigOption,
  ParsedDeployArguments,
  SecretSyncContext,
  SpawnFunction,
  SpawnSyncResult,
  TokenStepResult,
  WorkerSecretsRecord,
} from "../../scripts/types.js";

describe("types", () => {
  describe("AccountMuxConfigSchema", () => {
    test("validates valid mux configuration and infers AccountMuxConfig type", () => {
      const candidate: AccountMuxConfig = {
        token_id: "test-id",
        token_secret: "test-secret",
        signing_key_id: "test-key-id",
        private_key: "test-private-key",
      };
      const parsed = AccountMuxConfigSchema.parse(candidate);
      expect(parsed.token_id).toBe("test-id");
    });

    test("fails on empty required fields with specific error issues", () => {
      expect(() =>
        AccountMuxConfigSchema.parse({
          token_id: "",
          token_secret: "secret",
          signing_key_id: "key",
          private_key: "priv",
        }),
      ).toThrow("token_id is required");
    });
  });

  describe("AccountPlaybackRestrictionConfigSchema", () => {
    test("validates valid playback restriction configuration", () => {
      const candidate: AccountPlaybackRestrictionConfig = {
        id: "restr_1",
        allow_no_referrer: true,
        allowed_domains: ["example.com"],
      };
      const parsed = AccountPlaybackRestrictionConfigSchema.parse(candidate);
      expect(parsed.allowed_domains).toStrictEqual(["example.com"]);
    });

    test("fails when allowed_domains is empty", () => {
      expect(() =>
        AccountPlaybackRestrictionConfigSchema.parse({
          allowed_domains: [],
        }),
      ).toThrow("allowed_domains must contain at least one domain");
    });

    test("fails when allowed_domains is not an array", () => {
      expect(() =>
        AccountPlaybackRestrictionConfigSchema.parse({
          allowed_domains: "not-an-array",
        }),
      ).toThrow(/Expected array|Invalid input|expected array/i);
    });
  });

  describe("AccountTicketConfigSchema", () => {
    const validSecret = "0123456789abcdef0123456789abcdef";
    const validPrevious = "fedcba9876543210fedcba9876543210";

    test("validates valid ticket configuration and infers AccountTicketConfig type", () => {
      const candidate: AccountTicketConfig = {
        secret: validSecret,
        previous_secret: validPrevious,
        max_age_seconds: 3600,
      };
      const parsed = AccountTicketConfigSchema.parse(candidate);
      expect(parsed.secret).toBe(validSecret);
      expect(parsed.previous_secret).toBe(validPrevious);
      expect(parsed.max_age_seconds).toBe(3600);
    });

    test("validates ticket configuration with string max_age_seconds", () => {
      const candidate: AccountTicketConfig = {
        secret: `  ${validSecret}  `,
        max_age_seconds: "86400",
      };
      const parsed = AccountTicketConfigSchema.parse(candidate);
      expect(parsed.secret).toBe(validSecret);
      expect(parsed.max_age_seconds).toBe("86400");
    });

    test("fails when secret is shorter than 32 characters", () => {
      expect(() =>
        AccountTicketConfigSchema.parse({
          secret: "short-secret",
        }),
      ).toThrow(/must be at least 32 characters/i);
    });

    test("fails when secret contains placeholder prefix YOUR_", () => {
      expect(() =>
        AccountTicketConfigSchema.parse({
          secret: "YOUR_TICKET_SECRET_HMAC_KEY_123456789",
        }),
      ).toThrow(/placeholder/i);
    });

    test("fails when secret equals placeholder value", () => {
      expect(() =>
        AccountTicketConfigSchema.parse({
          secret: "YOUR_TICKET_SECRET_HMAC_KEY",
        }),
      ).toThrow(/placeholder/i);
    });

    test("fails when previous_secret is shorter than 32 characters", () => {
      expect(() =>
        AccountTicketConfigSchema.parse({
          secret: validSecret,
          previous_secret: "too-short",
        }),
      ).toThrow(/must be at least 32 characters/i);
    });

    test("fails when previous_secret contains YOUR_", () => {
      expect(() =>
        AccountTicketConfigSchema.parse({
          secret: validSecret,
          previous_secret: "YOUR_PREVIOUS_SECRET_KEY_123456789",
        }),
      ).toThrow(/placeholder/i);
    });

    test("fails when previous_secret equals secret", () => {
      expect(() =>
        AccountTicketConfigSchema.parse({
          secret: validSecret,
          previous_secret: validSecret,
        }),
      ).toThrow(/previous_secret must not equal secret/i);
    });

    test("fails when max_age_seconds is zero or negative", () => {
      expect(() =>
        AccountTicketConfigSchema.parse({
          secret: validSecret,
          max_age_seconds: 0,
        }),
      ).toThrow(/positive integer/i);

      expect(() =>
        AccountTicketConfigSchema.parse({
          secret: validSecret,
          max_age_seconds: -10,
        }),
      ).toThrow(/positive integer/i);

      expect(() =>
        AccountTicketConfigSchema.parse({
          secret: validSecret,
          max_age_seconds: "-10",
        }),
      ).toThrow(/positive integer/i);
    });

    test("fails when max_age_seconds is a floating point number or string", () => {
      expect(() =>
        AccountTicketConfigSchema.parse({
          secret: validSecret,
          max_age_seconds: 900.5,
        }),
      ).toThrow(/positive integer/i);

      expect(() =>
        AccountTicketConfigSchema.parse({
          secret: validSecret,
          max_age_seconds: "900.5",
        }),
      ).toThrow(/positive integer/i);
    });

    test("fails when max_age_seconds is a non-numeric string", () => {
      expect(() =>
        AccountTicketConfigSchema.parse({
          secret: validSecret,
          max_age_seconds: "invalid-number",
        }),
      ).toThrow(/positive integer/i);
    });

    test("fails when secret is empty", () => {
      expect(() =>
        AccountTicketConfigSchema.parse({
          secret: "",
        }),
      ).toThrow(/must be at least 32 characters|ticket secret is required/i);
    });
  });

  describe("AccountYamlConfigSchema", () => {
    test("validates valid root account configuration", () => {
      const candidate: AccountYamlConfig = {
        account_name: "test-store",
        mux: {
          token_id: "id",
          token_secret: "sec",
          signing_key_id: "key",
          private_key: "priv",
        },
        playback_restriction: {
          allowed_domains: ["example.com"],
        },
      };
      const parsed = AccountYamlConfigSchema.parse(candidate);
      expect(parsed.account_name).toBe("test-store");
    });

    test("validates valid root account configuration with ticket", () => {
      const candidate: AccountYamlConfig = {
        account_name: "test-store",
        mux: {
          token_id: "id",
          token_secret: "sec",
          signing_key_id: "key",
          private_key: "priv",
        },
        playback_restriction: {
          allowed_domains: ["example.com"],
        },
        ticket: {
          secret: "0123456789abcdef0123456789abcdef",
          previous_secret: "fedcba9876543210fedcba9876543210",
          max_age_seconds: 86_400,
        },
      };
      const parsed = AccountYamlConfigSchema.parse(candidate);
      expect(parsed.ticket?.secret).toBe("0123456789abcdef0123456789abcdef");
    });

    test("fails when ticket configuration is invalid", () => {
      expect(() =>
        AccountYamlConfigSchema.parse({
          account_name: "test-store",
          mux: {
            token_id: "id",
            token_secret: "sec",
            signing_key_id: "key",
            private_key: "priv",
          },
          playback_restriction: {
            allowed_domains: ["example.com"],
          },
          ticket: {
            secret: "",
          },
        }),
      ).toThrow("ticket secret is required");
    });

    test("fails when account_name is missing or empty", () => {
      expect(() =>
        AccountYamlConfigSchema.parse({
          account_name: "",
          mux: {
            token_id: "id",
            token_secret: "sec",
            signing_key_id: "key",
            private_key: "priv",
          },
          playback_restriction: {
            allowed_domains: ["example.com"],
          },
        }),
      ).toThrow("Missing account_name");
    });
  });

  describe("SpawnSyncResultSchema", () => {
    test("validates number or null status", () => {
      const numeric: SpawnSyncResult = { status: 0, stdout: "test-output" };
      const nullStatus: SpawnSyncResult = { status: null };

      expect(SpawnSyncResultSchema.parse(numeric).status).toBe(0);
      expect(SpawnSyncResultSchema.parse(numeric).stdout).toBe("test-output");
      expect(SpawnSyncResultSchema.parse(nullStatus).status).toBeNull();
    });

    test("fails on invalid status type", () => {
      const result = SpawnSyncResultSchema.safeParse({ status: "invalid-status" });
      expect(result.success).toBe(false);
    });

    test("allows checking SpawnFunction type contract with optional input", () => {
      const mockSpawn: SpawnFunction = () => ({ status: 0 });
      expect(mockSpawn("test", [], { stdio: "inherit", input: "test-input" }).status).toBe(0);
      expect(
        mockSpawn("test", [], { stdio: ["pipe", "inherit", "inherit"], input: "test-input" })
          .status,
      ).toBe(0);
    });
  });

  describe("ParsedDeployArgumentsSchema", () => {
    test("validates parsed arguments object", () => {
      const candidate: ParsedDeployArguments = {
        configPath: "accounts/my.yaml",
        passThroughArguments: ["--dry-run"],
      };
      const parsed = ParsedDeployArgumentsSchema.parse(candidate);
      expect(parsed.configPath).toBe("accounts/my.yaml");
      expect(parsed.passThroughArguments).toStrictEqual(["--dry-run"]);
    });

    test("fails on empty configPath", () => {
      const result = ParsedDeployArgumentsSchema.safeParse({
        configPath: "",
        passThroughArguments: [],
      });
      expect(result.success).toBe(false);
    });
  });

  describe("ExtractedConfigOptionSchema", () => {
    test("validates extracted option with path and consumed flag", () => {
      const candidate: ExtractedConfigOption = {
        path: "custom.yaml",
        consumedNext: true,
      };
      const parsed = ExtractedConfigOptionSchema.parse(candidate);
      expect(parsed.path).toBe("custom.yaml");
      expect(parsed.consumedNext).toBe(true);
    });

    test("validates extracted option without path", () => {
      const candidate: ExtractedConfigOption = {
        consumedNext: false,
      };
      const parsed = ExtractedConfigOptionSchema.parse(candidate);
      expect(parsed.consumedNext).toBe(false);
    });
  });

  describe("TokenStepResultSchema", () => {
    test("validates token step result with and without path", () => {
      const withPath: TokenStepResult = {
        configPath: "custom.yaml",
        consumedNext: false,
      };
      const withPassThrough: TokenStepResult = {
        passThroughArgument: "--dry-run",
        consumedNext: false,
      };

      expect(TokenStepResultSchema.parse(withPath).configPath).toBe("custom.yaml");
      expect(TokenStepResultSchema.parse(withPassThrough).passThroughArgument).toBe("--dry-run");
    });
  });

  describe("DeployAccumulatorSchema", () => {
    test("validates deploy accumulator structure", () => {
      const candidate: DeployAccumulator = {
        configPath: "config.yaml",
        passThroughArguments: ["--minify"],
        consumedNext: false,
      };
      const parsed = DeployAccumulatorSchema.parse(candidate);
      expect(parsed.consumedNext).toBe(false);
    });

    test("fails on non-boolean consumedNext", () => {
      const result = DeployAccumulatorSchema.safeParse({
        configPath: "config.yaml",
        passThroughArguments: [],
        consumedNext: "not-a-boolean",
      });
      expect(result.success).toBe(false);
    });
  });

  describe("WorkerSecretsRecordSchema", () => {
    test("validates string-to-string dictionary and infers WorkerSecretsRecord type", () => {
      const candidate: WorkerSecretsRecord = {
        MUX_SIGNING_KEY_ID: "key-123",
        MUX_PRIVATE_KEY: "private-key",
      };
      const parsed = WorkerSecretsRecordSchema.parse(candidate);
      expect(parsed).toStrictEqual(candidate);
    });

    test("fails on non-string dictionary values", () => {
      const result = WorkerSecretsRecordSchema.safeParse({
        MUX_SIGNING_KEY_ID: 123,
      });
      expect(result.success).toBe(false);
    });
  });

  describe("DeployFlagsSchema", () => {
    test("validates boolean deployment flags and infers DeployFlags type", () => {
      const candidate: DeployFlags = {
        skipSecrets: false,
        secretsOnly: true,
        dryRun: false,
      };
      const parsed = DeployFlagsSchema.parse(candidate);
      expect(parsed).toStrictEqual(candidate);
    });

    test("fails when required flag properties are missing or non-boolean", () => {
      const result = DeployFlagsSchema.safeParse({
        skipSecrets: false,
        dryRun: "true",
      });
      expect(result.success).toBe(false);
    });
  });

  describe("SecretSyncContextSchema", () => {
    test("validates valid secret sync context and infers SecretSyncContext type", () => {
      const candidate: SecretSyncContext = {
        workerName: "mux-video-store",
        secrets: { MUX_SIGNING_KEY_ID: "key" },
        flags: { skipSecrets: false, secretsOnly: false, dryRun: false },
      };
      const parsed = SecretSyncContextSchema.parse(candidate);
      expect(parsed.workerName).toBe("mux-video-store");
    });

    test("fails when workerName is empty", () => {
      const result = SecretSyncContextSchema.safeParse({
        workerName: "",
        secrets: {},
        flags: { skipSecrets: false, secretsOnly: false, dryRun: false },
      });
      expect(result.success).toBe(false);
    });
  });

  describe("AccountWorkerConfigSchema", () => {
    test("validates valid worker configuration with number expiration and cors origin", () => {
      const candidate: AccountWorkerConfig = {
        token_expiration_seconds: 3600,
        cors_allow_origin: "https://example.com",
      };
      const parsed = AccountWorkerConfigSchema.parse(candidate);
      expect(parsed.token_expiration_seconds).toBe(3600);
      expect(parsed.cors_allow_origin).toBe("https://example.com");
    });

    test("validates worker configuration with string token_expiration_seconds", () => {
      const candidate: AccountWorkerConfig = {
        token_expiration_seconds: "3600",
      };
      const parsed = AccountWorkerConfigSchema.parse(candidate);
      expect(parsed.token_expiration_seconds).toBe("3600");
    });

    test("fails when token_expiration_seconds is not a positive integer", () => {
      expect(() =>
        AccountWorkerConfigSchema.parse({
          token_expiration_seconds: 0,
        }),
      ).toThrow(/positive integer/i);

      expect(() =>
        AccountWorkerConfigSchema.parse({
          token_expiration_seconds: -10,
        }),
      ).toThrow(/positive integer/i);

      expect(() =>
        AccountWorkerConfigSchema.parse({
          token_expiration_seconds: "invalid",
        }),
      ).toThrow(/positive integer/i);
    });

    test("fails when cors_allow_origin is empty", () => {
      expect(() =>
        AccountWorkerConfigSchema.parse({
          cors_allow_origin: "",
        }),
      ).toThrow("cors_allow_origin cannot be empty");
    });
  });
});
