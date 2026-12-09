import { describe, expect, test } from "vitest";

import {
  EnvSchema,
  isValidVideoIdFormat,
  MuxAudienceSchema,
  SignQuerySchema,
  SignRequestBodySchema,
  TokenMappingSchema,
  VideoIdSchema,
  WorkerConfigSchema,
} from "@/types.js";
import type { Env, TokenMapping, WorkerConfig } from "@/types.js";

describe("types", () => {
  describe("isValidVideoIdFormat", () => {
    test("returns true for alphanumeric videoId strings within 128 chars", () => {
      expect(isValidVideoIdFormat("video123")).toBe(true);
      expect(isValidVideoIdFormat("a".repeat(128))).toBe(true);
    });

    test("returns false for non-alphanumeric, empty, or oversized strings", () => {
      expect(isValidVideoIdFormat("favicon.ico")).toBe(false);
      expect(isValidVideoIdFormat("robots.txt")).toBe(false);
      expect(isValidVideoIdFormat("bad-id!")).toBe(false);
      expect(isValidVideoIdFormat("")).toBe(false);
      expect(isValidVideoIdFormat("   ")).toBe(false);
      expect(isValidVideoIdFormat("a".repeat(129))).toBe(false);
    });
  });

  describe("WorkerConfigSchema", () => {
    test("allows creating valid WorkerConfig structures", () => {
      const mapping: TokenMapping = { name: "playback", audience: "v" };
      const config: WorkerConfig = {
        tokenTypes: [mapping],
        expirationSeconds: 3600,
        corsOrigin: "*",
        ticketSecrets: [],
      };
      expect(config.tokenTypes).toStrictEqual([mapping]);
      expect(config.expirationSeconds).toBe(3600);
      expect(config.corsOrigin).toBe("*");
      expect(config.ticketSecrets).toStrictEqual([]);
    });

    test("validates WorkerConfig using WorkerConfigSchema", () => {
      const parsed = WorkerConfigSchema.parse({
        tokenTypes: [{ name: "playback", audience: "v" }],
        expirationSeconds: 3600,
        corsOrigin: "*",
      });
      expect(parsed.expirationSeconds).toBe(3600);
    });

    test("fails validation when tokenTypes is empty", () => {
      expect(() =>
        WorkerConfigSchema.parse({
          tokenTypes: [],
          expirationSeconds: 3600,
          corsOrigin: "*",
        }),
      ).toThrow(/at least one token mapping is required/i);
    });

    test("fails validation when corsOrigin is empty", () => {
      expect(() =>
        WorkerConfigSchema.parse({
          tokenTypes: [{ name: "playback", audience: "v" }],
          expirationSeconds: 3600,
          corsOrigin: "",
        }),
      ).toThrow(/CORS origin is required/i);
    });
  });

  describe("TokenMappingSchema", () => {
    test("validates token mapping schemas", () => {
      const parsed = TokenMappingSchema.parse({ name: "playback", audience: "v" });
      expect(parsed.name).toBe("playback");
      expect(parsed.audience).toBe("v");
    });

    test("fails validation when audience is not a valid Mux audience", () => {
      expect(() => TokenMappingSchema.parse({ name: "playback", audience: "unsupported" })).toThrow(
        /invalid/i,
      );
    });

    test("validates all valid Mux audience options", () => {
      for (const aud of MuxAudienceSchema.options) {
        const parsed = TokenMappingSchema.parse({ name: "test", audience: aud });
        expect(parsed.audience).toBe(aud);
      }
    });
  });

  describe("VideoIdSchema", () => {
    test("validates valid alphanumeric videoId and trims whitespace", () => {
      const parsed = VideoIdSchema.parse("  24X02Q8vUa3lC02uHh00Z48x  ");
      expect(parsed).toBe("24X02Q8vUa3lC02uHh00Z48x");
    });

    test("fails validation when videoId contains non-alphanumeric characters", () => {
      expect(() => VideoIdSchema.parse("video-123")).toThrow(/alphanumeric/i);
      expect(() => VideoIdSchema.parse("video_123")).toThrow(/alphanumeric/i);
      expect(() => VideoIdSchema.parse("video.123")).toThrow(/alphanumeric/i);
      expect(() => VideoIdSchema.parse("video/123")).toThrow(/alphanumeric/i);
      expect(() => VideoIdSchema.parse("video 123")).toThrow(/alphanumeric/i);
      expect(() => VideoIdSchema.parse("video!123")).toThrow(/alphanumeric/i);
    });

    test("fails validation when videoId exceeds 128 characters", () => {
      const tooLong = "a".repeat(129);
      expect(() => VideoIdSchema.parse(tooLong)).toThrow(/128 characters/i);
    });

    test("validates videoId with exactly 128 characters", () => {
      const exactLength = "a".repeat(128);
      expect(VideoIdSchema.parse(exactLength)).toBe(exactLength);
    });

    test("fails validation when videoId is empty or whitespace", () => {
      expect(() => VideoIdSchema.parse("")).toThrow(/Missing required query parameter: videoId/);
      expect(() => VideoIdSchema.parse("   ")).toThrow(/Missing required query parameter: videoId/);
    });
  });

  describe("SignRequestBodySchema", () => {
    test("validates valid request body with alphanumeric videoId", () => {
      const parsed = SignRequestBodySchema.parse({ videoId: "video123" });
      expect(parsed.videoId).toBe("video123");
    });

    test("fails validation when videoId is not alphanumeric", () => {
      expect(() => SignRequestBodySchema.parse({ videoId: "video-123" })).toThrow(/alphanumeric/i);
    });

    test("fails validation when sig is not 64 hex characters", () => {
      expect(() => SignRequestBodySchema.parse({ videoId: "v1", sig: "short" })).toThrow(
        "sig must be a 64-character hex string",
      );
    });

    test("fails validation when exp is not an integer", () => {
      expect(() => SignRequestBodySchema.parse({ videoId: "v1", exp: "not-int" })).toThrow(
        "exp must be an integer",
      );
      expect(() => SignRequestBodySchema.parse({ videoId: "v1", exp: 123.45 })).toThrow(
        "exp must be an integer",
      );
    });

    test("fails validation when subject exceeds 128 characters", () => {
      expect(() =>
        SignRequestBodySchema.parse({ videoId: "v1", subject: "a".repeat(129) }),
      ).toThrow("subject exceeds maximum length of 128 characters");
    });
  });

  describe("SignQuerySchema", () => {
    test("validates valid videoId and trims whitespace", () => {
      const parsed = SignQuerySchema.parse({ videoId: "  vid123  " });
      expect(parsed.videoId).toBe("vid123");
    });

    test("fails validation when videoId contains non-alphanumeric characters", () => {
      expect(() => SignQuerySchema.parse({ videoId: "vid-123" })).toThrow(/alphanumeric/i);
    });

    test("fails validation when videoId is missing", () => {
      expect(() => SignQuerySchema.parse({})).toThrow(/Missing required query parameter: videoId/);
    });

    test("fails validation when videoId is empty or whitespace", () => {
      expect(() => SignQuerySchema.parse({ videoId: "   " })).toThrow(
        /Missing required query parameter: videoId/,
      );
    });

    test("fails validation when sig is not 64 hex characters", () => {
      expect(() => SignQuerySchema.parse({ videoId: "v1", sig: "short" })).toThrow(
        "sig must be a 64-character hex string",
      );
    });

    test("fails validation when exp is not an integer", () => {
      expect(() => SignQuerySchema.parse({ videoId: "v1", exp: "not-int" })).toThrow(
        "exp must be an integer",
      );
      expect(() => SignQuerySchema.parse({ videoId: "v1", exp: 123.45 })).toThrow(
        "exp must be an integer",
      );
    });

    test("fails validation when subject exceeds 128 characters", () => {
      expect(() => SignQuerySchema.parse({ videoId: "v1", subject: "a".repeat(129) })).toThrow(
        "subject exceeds maximum length of 128 characters",
      );
    });
  });

  describe("EnvSchema", () => {
    test("allows creating valid Env structures", () => {
      const env: Env = {
        MUX_SIGNING_KEY_ID: "key",
        MUX_PRIVATE_KEY: "secret",
      };
      expect(env.MUX_SIGNING_KEY_ID).toBe("key");
      expect(env.MUX_PRIVATE_KEY).toBe("secret");
    });

    test("validates Env schema successfully with valid credentials", () => {
      const parsed = EnvSchema.parse({
        MUX_SIGNING_KEY_ID: "key-123",
        MUX_PRIVATE_KEY: "secret-456",
        TOKEN_EXPIRATION_SECONDS: "3600",
      });
      expect(parsed.MUX_SIGNING_KEY_ID).toBe("key-123");
    });

    test("fails validation when required keys are missing", () => {
      expect(() => EnvSchema.parse({})).toThrow(/MUX_SIGNING_KEY_ID/i);
    });
  });
});
