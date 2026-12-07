import console from "node:console";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import process from "node:process";
import { dump, load } from "js-yaml";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { ZodError } from "zod";

import {
  buildRestrictionConfig,
  createMuxClient,
  executeIfDirect,
  extractArgValue,
  extractRestrictionErrorMessage,
  formatCloudflareEnv,
  hasAllCredentials,
  hasValidDomains,
  isDirectExecution,
  loadYamlConfig,
  main,
  parseCliArgs,
  resolveConfigErrorMessage,
  runSync,
  syncRestrictionWithMux,
  updateYamlConfig,
  validateConfig,
  validateMuxCredentials,
  validatePlaybackRestriction,
} from "../../scripts/sync-restrictions.js";

import type { AccountYamlConfig } from "../../scripts/sync-restrictions.js";

type CreateMockFn = (params: {
  readonly referrer: {
    readonly allowed_domains: readonly string[];
    readonly allow_no_referrer?: boolean;
  };
  readonly user_agent: Record<string, unknown>;
}) => Promise<{ readonly id: string }>;

type UpdateMockFn = (
  id: string,
  params: {
    readonly allowed_domains: readonly string[];
    readonly allow_no_referrer?: boolean;
  },
) => Promise<{ readonly id: string }>;

describe("sync-restrictions", () => {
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
      id: "",
      allow_no_referrer: false,
      allowed_domains: ["example.com", "store.example.com"],
    },
  };

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "mux-test-"));
    testConfigPath = path.join(tempDir, "account.yaml");
    fs.writeFileSync(testConfigPath, dump(validSampleConfig), "utf8");
  });

  afterEach(() => {
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  describe("extractArgValue", () => {
    test("extracts value from --config=value", () => {
      expect(extractArgValue("--config=custom.yaml")).toBe("custom.yaml");
    });

    test("extracts value from --config nextArg", () => {
      expect(extractArgValue("--config", "next.yaml")).toBe("next.yaml");
    });

    test("returns undefined when --config has no nextArg", () => {
      expect(extractArgValue("--config", undefined)).toBeUndefined();
    });

    test("returns undefined for other arguments", () => {
      expect(extractArgValue("--other")).toBeUndefined();
    });
  });

  describe("parseCliArgs", () => {
    test("returns path from --config argument", () => {
      const args = ["node", "script.ts", "--config", "accounts/test.yaml"];
      expect(parseCliArgs(args)).toBe("accounts/test.yaml");
    });

    test("returns path from --config=value syntax", () => {
      const args = ["node", "script.ts", "--config=accounts/custom.yaml"];
      expect(parseCliArgs(args)).toBe("accounts/custom.yaml");
    });

    test("defaults to config.example.yaml when no flag is provided", () => {
      const args = ["node", "script.ts"];
      expect(parseCliArgs(args)).toBe("config.example.yaml");
    });

    test("defaults when trailing --config lacks argument", () => {
      const args = ["node", "script.ts", "--config"];
      expect(parseCliArgs(args)).toBe("config.example.yaml");
    });
  });

  describe("hasAllCredentials", () => {
    test("returns true when all credential fields are present", () => {
      expect(hasAllCredentials(validSampleConfig.mux)).toBe(true);
    });

    test("returns false when any credential field is empty or missing", () => {
      expect(
        hasAllCredentials({
          token_id: "",
          token_secret: "secret",
          signing_key_id: "key",
          private_key: "priv",
        }),
      ).toBe(false);
      expect(
        hasAllCredentials({
          token_id: "id",
          token_secret: "",
          signing_key_id: "key",
          private_key: "priv",
        }),
      ).toBe(false);
      expect(
        hasAllCredentials({
          token_id: "id",
          token_secret: "secret",
          signing_key_id: "",
          private_key: "priv",
        }),
      ).toBe(false);
      expect(
        hasAllCredentials({
          token_id: "id",
          token_secret: "secret",
          signing_key_id: "key",
          private_key: "",
        }),
      ).toBe(false);
    });

    test("returns false when credentials contain non-string types", () => {
      expect(
        hasAllCredentials({
          token_id: 12_345 as unknown as string,
          token_secret: "secret",
          signing_key_id: "key",
          private_key: "priv",
        }),
      ).toBe(false);
    });
  });

  describe("validateMuxCredentials", () => {
    test("returns validated credentials when object is valid", () => {
      const result = validateMuxCredentials(validSampleConfig.mux);
      expect(result.token_id).toBe("token-id-123");
    });

    test("throws error when mux object is null or missing credentials", () => {
      expect(() => validateMuxCredentials(null)).toThrow("Missing required Mux credentials");
      expect(() => validateMuxCredentials({})).toThrow("Missing required Mux credentials");
    });

    test("throws error when credential properties are non-strings", () => {
      expect(() =>
        validateMuxCredentials({
          token_id: 12_345,
          token_secret: "secret",
          signing_key_id: "key",
          private_key: "priv",
        }),
      ).toThrow("Missing required Mux credentials");
    });
  });

  describe("hasValidDomains", () => {
    test("returns true for non-empty arrays", () => {
      expect(hasValidDomains(["example.com"])).toBe(true);
    });

    test("returns false for non-arrays or empty arrays", () => {
      expect(hasValidDomains([])).toBe(false);
      expect(hasValidDomains("string")).toBe(false);
    });
  });

  describe("buildRestrictionConfig", () => {
    test("constructs normalized restriction configuration", () => {
      const result = buildRestrictionConfig({ id: "restr_1", allow_no_referrer: true }, [
        "example.com",
      ]);
      expect(result).toStrictEqual({
        id: "restr_1",
        allow_no_referrer: true,
        allowed_domains: ["example.com"],
      });
    });

    test("defaults allow_no_referrer to false and id to empty string", () => {
      const result = buildRestrictionConfig({}, ["example.com"]);
      expect(result).toStrictEqual({
        id: "",
        allow_no_referrer: false,
        allowed_domains: ["example.com"],
      });
    });
  });

  describe("extractRestrictionErrorMessage", () => {
    test("returns message from issue when issues are present", () => {
      const error = new ZodError([
        {
          code: "custom",
          path: ["allowed_domains"],
          message: "custom restriction error",
        },
      ]);
      expect(extractRestrictionErrorMessage(error)).toBe("custom restriction error");
    });

    test("returns fallback message when issues are empty", () => {
      const error = new ZodError([]);
      expect(extractRestrictionErrorMessage(error)).toBe(
        "Invalid playback restriction configuration",
      );
    });
  });

  describe("resolveConfigErrorMessage", () => {
    test("returns 'Missing account_name' when account_name path fails", () => {
      const error = new ZodError([
        {
          code: "custom",
          path: ["account_name"],
          message: "any message",
        },
      ]);
      expect(resolveConfigErrorMessage(error)).toBe("Missing account_name");
    });

    test("returns issue message when other field fails", () => {
      const error = new ZodError([
        {
          code: "custom",
          path: ["mux", "token_id"],
          message: "token_id is required",
        },
      ]);
      expect(resolveConfigErrorMessage(error)).toBe("token_id is required");
    });

    test("returns 'Invalid configuration' when issues are empty", () => {
      const error = new ZodError([]);
      expect(resolveConfigErrorMessage(error)).toBe("Invalid configuration");
    });
  });

  describe("validatePlaybackRestriction", () => {
    test("returns typed restriction config when structure is valid", () => {
      const result = validatePlaybackRestriction(validSampleConfig.playback_restriction);
      expect(result.allowed_domains).toStrictEqual(["example.com", "store.example.com"]);
    });

    test("throws error when restriction is not an object or domains is empty", () => {
      expect(() => validatePlaybackRestriction(null)).toThrow(
        "Missing playback_restriction configuration",
      );
      expect(() => validatePlaybackRestriction({ allowed_domains: [] })).toThrow(
        "allowed_domains must contain at least one domain",
      );
    });

    test("throws specific error message when allow_no_referrer is not boolean", () => {
      expect(() =>
        validatePlaybackRestriction({
          allowed_domains: ["example.com"],
          allow_no_referrer: "not-a-boolean",
        }),
      ).toThrow(/expected boolean/i);
    });
  });

  describe("validateConfig", () => {
    test("returns typed config when structure is valid", () => {
      const validated = validateConfig(validSampleConfig);
      expect(validated.account_name).toBe("test-account");
    });

    test("throws error when input is null or non-object", () => {
      expect(() => validateConfig(null)).toThrow("Invalid configuration");
      expect(() => validateConfig("string")).toThrow("Invalid configuration");
    });

    test("throws error when account_name is missing", () => {
      const invalid = { ...validSampleConfig, account_name: "" };
      expect(() => validateConfig(invalid)).toThrow("Missing account_name");
    });

    test("throws specific error when credentials in mux configuration are missing", () => {
      const invalidMux = {
        ...validSampleConfig,
        mux: {
          ...validSampleConfig.mux,
          private_key: "",
        },
      };
      expect(() => validateConfig(invalidMux)).toThrow("private_key is required");
    });
  });

  describe("loadYamlConfig", () => {
    test("reads and parses valid yaml configuration from disk", () => {
      const loaded = loadYamlConfig(testConfigPath);
      expect(loaded.account_name).toBe("test-account");
      expect(loaded.mux.token_id).toBe("token-id-123");
    });

    test("throws error when file does not exist", () => {
      expect(() => loadYamlConfig(path.join(tempDir, "missing.yaml"))).toThrow(/ENOENT/);
    });
  });

  describe("syncRestrictionWithMux", () => {
    test("creates new restriction when id is empty", async () => {
      const createMock = vi.fn<CreateMockFn>().mockResolvedValue({ id: "restr_new_123" });
      const updateMock = vi.fn<UpdateMockFn>();
      const mockClient = {
        video: {
          playbackRestrictions: {
            create: createMock,
            updateReferrer: updateMock,
          },
        },
      };

      const result = await syncRestrictionWithMux(
        mockClient as never,
        validSampleConfig.playback_restriction,
      );

      expect(result).toStrictEqual({ id: "restr_new_123", isNew: true });
      expect(createMock).toHaveBeenCalledWith({
        referrer: {
          allowed_domains: ["example.com", "store.example.com"],
          allow_no_referrer: false,
        },
        user_agent: {},
      });
    });

    test("updates existing restriction when id is present and allow_no_referrer is undefined", async () => {
      const createMock = vi.fn<CreateMockFn>();
      const updateMock = vi.fn<UpdateMockFn>().mockResolvedValue({ id: "restr_existing_456" });

      const mockClient = {
        video: {
          playbackRestrictions: {
            create: createMock,
            updateReferrer: updateMock,
          },
        },
      };

      const existingConfig = {
        allowed_domains: ["example.com", "store.example.com"],
        id: "restr_existing_456",
      };

      const result = await syncRestrictionWithMux(mockClient as never, existingConfig);

      expect(result).toStrictEqual({ id: "restr_existing_456", isNew: false });
      expect(updateMock).toHaveBeenCalledWith("restr_existing_456", {
        allowed_domains: ["example.com", "store.example.com"],
        allow_no_referrer: false,
      });
    });
  });

  describe("updateYamlConfig", () => {
    test("writes updated restriction ID back to yaml file", () => {
      updateYamlConfig(testConfigPath, validSampleConfig, "restr_written_789");

      const fileContent = fs.readFileSync(testConfigPath, "utf8");
      const parsed: AccountYamlConfig = load(fileContent) as AccountYamlConfig;

      expect(parsed.playback_restriction.id).toBe("restr_written_789");
    });

    test("preserves yaml comments when updating restriction ID", () => {
      const yamlWithComments = [
        "# Account configuration comment",
        'account_name: "test-account"',
        "mux:",
        '  token_id: "token-id-123"',
        '  token_secret: "token-secret-456"',
        '  signing_key_id: "signing-key-789"',
        '  private_key: "private-key-pem"',
        "playback_restriction:",
        "  # Restriction comment",
        '  id: ""',
        "  allow_no_referrer: false",
        "  allowed_domains:",
        '    - "example.com"',
      ].join("\n");
      const commentFilePath = path.join(tempDir, "commented.yaml");
      fs.writeFileSync(commentFilePath, yamlWithComments, "utf8");

      updateYamlConfig(commentFilePath, validSampleConfig, "restr_preserved_123");

      const result = fs.readFileSync(commentFilePath, "utf8");
      expect(result).toContain("# Account configuration comment");
      expect(result).toContain("# Restriction comment");
      expect(result).toContain('id: "restr_preserved_123"');
    });

    test("falls back to yaml dump when id property is missing in yaml file", () => {
      const yamlWithoutId = [
        'account_name: "test-account"',
        "mux:",
        '  token_id: "token-id-123"',
        '  token_secret: "token-secret-456"',
        '  signing_key_id: "signing-key-789"',
        '  private_key: "private-key-pem"',
        "playback_restriction:",
        "  allow_no_referrer: false",
        "  allowed_domains:",
        '    - "example.com"',
      ].join("\n");
      const noIdFilePath = path.join(tempDir, "no-id.yaml");
      fs.writeFileSync(noIdFilePath, yamlWithoutId, "utf8");

      updateYamlConfig(noIdFilePath, validSampleConfig, "restr_fallback_456");

      const fileContent = fs.readFileSync(noIdFilePath, "utf8");
      const parsed: AccountYamlConfig = load(fileContent) as AccountYamlConfig;
      expect(parsed.playback_restriction.id).toBe("restr_fallback_456");
    });

    test("updates restriction id without touching earlier id property in yaml", () => {
      const yamlWithMultipleIds = [
        'account_name: "test-account"',
        'id: "earlier-id-123"',
        "playback_restriction:",
        '  id: ""',
        "  allow_no_referrer: false",
        "  allowed_domains:",
        '    - "example.com"',
      ].join("\n");
      const multiIdFilePath = path.join(tempDir, "multi-id.yaml");
      fs.writeFileSync(multiIdFilePath, yamlWithMultipleIds, "utf8");

      updateYamlConfig(multiIdFilePath, validSampleConfig, "restr_correct_id");

      const content = fs.readFileSync(multiIdFilePath, "utf8");
      expect(content).toContain('id: "earlier-id-123"');
      expect(content).toContain('id: "restr_correct_id"');
    });

    test("handles newId containing dollar sign patterns safely", () => {
      updateYamlConfig(testConfigPath, validSampleConfig, "restr_$1_$2_test");
      const fileContent = fs.readFileSync(testConfigPath, "utf8");
      expect(fileContent).toContain('id: "restr_$1_$2_test"');
    });
  });

  describe("formatCloudflareEnv", () => {
    test("returns formatted environment variables output string with scoped worker commands", () => {
      const output = formatCloudflareEnv(validSampleConfig, "restr_final_999");

      expect(output).toContain("Cloudflare Worker Configuration for [test-account]:");
      expect(output).toContain("Worker Name: mux-video-test-account");
      expect(output).toContain(
        "pnpm exec wrangler secret put MUX_SIGNING_KEY_ID --name mux-video-test-account",
      );
      expect(output).toContain(
        "pnpm exec wrangler secret put MUX_PRIVATE_KEY --name mux-video-test-account",
      );
      expect(output).toContain(
        "pnpm exec wrangler secret put MUX_PLAYBACK_RESTRICTION_ID --name mux-video-test-account",
      );
      expect(output).toContain("pnpm run deploy:account -- --config=");
    });
  });

  describe("createMuxClient", () => {
    test("creates Mux instance with credentials", () => {
      const client = createMuxClient(validSampleConfig.mux);
      expect(client).toBeDefined();
      expect(client.video).toBeDefined();
    });
  });

  describe("runSync", () => {
    test("runs end-to-end sync creating restriction and updating yaml file", async () => {
      const createMock = vi.fn<CreateMockFn>().mockResolvedValue({ id: "restr_auto_created" });
      const updateMock = vi.fn<UpdateMockFn>();

      const mockClient = {
        video: {
          playbackRestrictions: {
            create: createMock,
            updateReferrer: updateMock,
          },
        },
      };

      const result = await runSync(testConfigPath, mockClient as never);
      expect(result).toStrictEqual({ id: "restr_auto_created", isNew: true });

      const reloaded = loadYamlConfig(testConfigPath);
      expect(reloaded.playback_restriction.id).toBe("restr_auto_created");
    });

    test("runs end-to-end sync updating existing restriction without rewriting yaml", async () => {
      const existingConfigPath = path.join(tempDir, "existing.yaml");
      fs.writeFileSync(
        existingConfigPath,
        dump({
          ...validSampleConfig,
          playback_restriction: {
            ...validSampleConfig.playback_restriction,
            id: "restr_already_there",
          },
        }),
        "utf8",
      );

      const createMock = vi.fn<CreateMockFn>();
      const updateMock = vi.fn<UpdateMockFn>().mockResolvedValue({ id: "restr_already_there" });

      const mockClient = {
        video: {
          playbackRestrictions: {
            create: createMock,
            updateReferrer: updateMock,
          },
        },
      };

      const result = await runSync(existingConfigPath, mockClient as never);
      expect(result).toStrictEqual({ id: "restr_already_there", isNew: false });
    });
  });

  describe("main", () => {
    test("executes main successfully with parsed arguments", async () => {
      const origArgv = [...process.argv];
      process.argv = ["node", "sync-restrictions.ts", `--config=${testConfigPath}`];

      const createMock = vi.fn<CreateMockFn>().mockResolvedValue({ id: "restr_auto_created" });
      const updateMock = vi.fn<UpdateMockFn>();

      const mockClient = {
        video: {
          playbackRestrictions: {
            create: createMock,
            updateReferrer: updateMock,
          },
        },
      };

      await expect(main(mockClient as never)).resolves.toBeUndefined();
      process.argv = origArgv;
    });

    test("instantiates default client when customClient is omitted", async () => {
      const origArgv = [...process.argv];
      process.argv = ["node", "sync-restrictions.ts", `--config=${testConfigPath}`];
      const exitSpy = vi.spyOn(process, "exit").mockImplementation((() => undefined) as never);
      const dummyClient = createMuxClient(validSampleConfig.mux);
      const proto = Object.getPrototypeOf(dummyClient.video.playbackRestrictions) as {
        create: (...args: unknown[]) => Promise<{ id: string }>;
      };
      const defaultMockedRestriction = { id: "restr_default_mocked" };
      const createSpy = vi.spyOn(proto, "create").mockResolvedValue(defaultMockedRestriction);

      await main();
      expect(exitSpy).not.toHaveBeenCalled();
      expect(createSpy).toHaveBeenCalled();

      createSpy.mockRestore();
      exitSpy.mockRestore();
      process.argv = origArgv;
    });

    test("exits with status 1 on sync failure", async () => {
      const origArgv = [...process.argv];
      process.argv = ["node", "sync-restrictions.ts", "--config=non-existent.yaml"];
      const exitSpy = vi.spyOn(process, "exit").mockImplementation((() => undefined) as never);
      const errorSpy = vi.spyOn(console, "error").mockReturnValue(undefined);

      await main();
      expect(exitSpy).toHaveBeenCalledWith(1);

      errorSpy.mockRestore();
      exitSpy.mockRestore();
      process.argv = origArgv;
    });
  });

  describe("isDirectExecution", () => {
    test("returns true for sync-restrictions.ts and sync-restrictions.js", () => {
      expect(isDirectExecution("/app/scripts/sync-restrictions.ts")).toBe(true);
      expect(isDirectExecution("/app/dist/sync-restrictions.js")).toBe(true);
    });

    test("returns false for undefined, empty string or other files", () => {
      expect(isDirectExecution(undefined)).toBe(false);
      expect(isDirectExecution("")).toBe(false);
      expect(isDirectExecution("/app/scripts/other.ts")).toBe(false);
    });
  });

  describe("executeIfDirect", () => {
    test("invokes main when argv1 matches direct execution", async () => {
      const origArgv = [...process.argv];
      process.argv = ["node", "sync-restrictions.ts", `--config=${testConfigPath}`];

      const createMock = vi.fn<CreateMockFn>().mockResolvedValue({ id: "restr_auto_created" });
      const updateMock = vi.fn<UpdateMockFn>();

      const mockClient = {
        video: {
          playbackRestrictions: {
            create: createMock,
            updateReferrer: updateMock,
          },
        },
      };

      await expect(
        executeIfDirect("/path/sync-restrictions.ts", mockClient as never),
      ).resolves.toBeUndefined();
      process.argv = origArgv;
    });

    test("does not invoke main when argv1 is not direct", async () => {
      await expect(executeIfDirect("other.ts")).resolves.toBeUndefined();
    });
  });
});
