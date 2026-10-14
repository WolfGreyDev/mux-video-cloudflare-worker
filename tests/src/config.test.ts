import { describe, expect, test } from "vitest";

import {
  extractValidMappings,
  parseConfig,
  parseCorsOrigin,
  parseExpiration,
  parseMappingSegment,
  parseNumericString,
  parseNumericValue,
  parseRestrictionId,
  parseTokenTypes,
} from "@/config.js";

import type { Env, TokenMapping, WorkerConfig } from "@/types.js";

describe("config", () => {
  const baseEnv: Env = {
    MUX_SIGNING_KEY_ID: "key-123",
    MUX_PRIVATE_KEY: "private-key-pem",
  };

  describe("parseMappingSegment", () => {
    test("returns undefined when no colon exists or colon is at start", () => {
      expect(parseMappingSegment("invalid")).toBeUndefined();
      expect(parseMappingSegment(":audience")).toBeUndefined();
    });

    test("returns undefined when name or audience is empty after trimming", () => {
      expect(parseMappingSegment("name:")).toBeUndefined();
      expect(parseMappingSegment("  :  ")).toBeUndefined();
      expect(parseMappingSegment("name:   ")).toBeUndefined();
    });

    test("returns parsed TokenMapping when valid", () => {
      expect(parseMappingSegment("playback:v")).toStrictEqual({
        name: "playback",
        audience: "v",
      });
      expect(parseMappingSegment("  thumbnail : t  ")).toStrictEqual({
        name: "thumbnail",
        audience: "t",
      });
    });
  });

  describe("extractValidMappings", () => {
    test("extracts only valid mappings and discards invalid ones", () => {
      const segments = ["playback:v", "invalid", "", "thumbnail:t", ":"];
      const result = extractValidMappings(segments);

      expect(result).toStrictEqual([
        { name: "playback", audience: "v" },
        { name: "thumbnail", audience: "t" },
      ]);
    });
  });

  describe("parseTokenTypes", () => {
    const defaultTokens: readonly TokenMapping[] = [
      { name: "playback", audience: "v" },
      { name: "thumbnail", audience: "t" },
      { name: "storyboard", audience: "s" },
    ];

    test("returns default mappings when input is undefined", () => {
      const result: readonly TokenMapping[] = parseTokenTypes(undefined);
      expect(result).toStrictEqual(defaultTokens);
    });

    test("returns default mappings when input is an empty string or whitespace", () => {
      expect(parseTokenTypes("")).toStrictEqual(defaultTokens);
      expect(parseTokenTypes("   ")).toStrictEqual(defaultTokens);
    });

    test("parses valid comma-separated token mappings", () => {
      const input = "playback:v,thumbnail:t,storyboard:s,drm:drm_license";
      const result: readonly TokenMapping[] = parseTokenTypes(input);

      expect(result).toStrictEqual([
        { name: "playback", audience: "v" },
        { name: "thumbnail", audience: "t" },
        { name: "storyboard", audience: "s" },
        { name: "drm", audience: "drm_license" },
      ]);
    });

    test("trims whitespace around names and audiences", () => {
      const input = "  playback : v ,  thumbnail : t  ";
      const result: readonly TokenMapping[] = parseTokenTypes(input);

      expect(result).toStrictEqual([
        { name: "playback", audience: "v" },
        { name: "thumbnail", audience: "t" },
      ]);
    });

    test("ignores malformed segments without colons or missing name/audience", () => {
      const input = "invalid, :audience, name:, valid:v, , ::, invalid_aud:unsupported";
      const result: readonly TokenMapping[] = parseTokenTypes(input);

      expect(result).toStrictEqual([{ name: "valid", audience: "v" }]);
    });

    test("falls back to default mappings if all parsed segments are malformed", () => {
      const input = "invalid1, invalid2, ::, :";
      const result: readonly TokenMapping[] = parseTokenTypes(input);

      expect(result).toStrictEqual(defaultTokens);
    });
  });

  describe("parseNumericValue", () => {
    test("returns floor of positive finite number", () => {
      expect(parseNumericValue(3600.8)).toBe(3600);
      expect(parseNumericValue(10_800)).toBe(10_800);
    });

    test("returns default 7200 for 0, negative, NaN or Infinity", () => {
      expect(parseNumericValue(0)).toBe(7200);
      expect(parseNumericValue(-500)).toBe(7200);
      expect(parseNumericValue(Number.NaN)).toBe(7200);
      expect(parseNumericValue(Number.POSITIVE_INFINITY)).toBe(7200);
    });
  });

  describe("parseNumericString", () => {
    test("parses valid positive string numbers", () => {
      expect(parseNumericString("3600")).toBe(3600);
      expect(parseNumericString("  1800  ")).toBe(1800);
    });

    test("returns default 7200 for invalid string numbers", () => {
      expect(parseNumericString("abc")).toBe(7200);
      expect(parseNumericString("-100")).toBe(7200);
    });
  });

  describe("parseExpiration", () => {
    const defaultExpiration = 7200;

    test("returns default 7200 seconds when undefined", () => {
      expect(parseExpiration(undefined)).toBe(defaultExpiration);
    });

    test("returns default 7200 seconds when empty string or whitespace", () => {
      expect(parseExpiration("")).toBe(defaultExpiration);
      expect(parseExpiration("   ")).toBe(defaultExpiration);
    });

    test("parses a valid numeric string into seconds", () => {
      expect(parseExpiration("3600")).toBe(3600);
      expect(parseExpiration(" 1800 ")).toBe(1800);
    });

    test("accepts a positive number directly", () => {
      expect(parseExpiration(10_800)).toBe(10_800);
    });

    test("falls back to default when input is non-numeric, zero, or negative", () => {
      expect(parseExpiration("not-a-number")).toBe(defaultExpiration);
      expect(parseExpiration("0")).toBe(defaultExpiration);
      expect(parseExpiration("-500")).toBe(defaultExpiration);
      expect(parseExpiration(0)).toBe(defaultExpiration);
      expect(parseExpiration(-100)).toBe(defaultExpiration);
    });
  });

  describe("parseCorsOrigin", () => {
    test("returns wildcard '*' when undefined or empty string or whitespace", () => {
      expect(parseCorsOrigin(undefined)).toBe("*");
      expect(parseCorsOrigin("")).toBe("*");
      expect(parseCorsOrigin("   ")).toBe("*");
    });

    test("returns trimmed origin when valid string is provided", () => {
      expect(parseCorsOrigin("https://example.com")).toBe("https://example.com");
      expect(parseCorsOrigin("  https://store.myshopify.com  ")).toBe(
        "https://store.myshopify.com",
      );
    });
  });

  describe("parseRestrictionId", () => {
    test("returns undefined when raw input is undefined or empty whitespace", () => {
      expect(parseRestrictionId(undefined)).toBeUndefined();
      expect(parseRestrictionId("")).toBeUndefined();
      expect(parseRestrictionId("   ")).toBeUndefined();
    });

    test("returns trimmed string when valid ID is passed", () => {
      expect(parseRestrictionId("restr_123")).toBe("restr_123");
      expect(parseRestrictionId("  restr_456  ")).toBe("restr_456");
    });
  });

  describe("parseConfig", () => {
    test("returns default worker configuration for minimal env", () => {
      const config: WorkerConfig = parseConfig(baseEnv);

      expect(config.expirationSeconds).toBe(7200);
      expect(config.corsOrigin).toBe("*");
      expect(config.restrictionId).toBeUndefined();
      expect(config.tokenTypes).toStrictEqual([
        { name: "playback", audience: "v" },
        { name: "thumbnail", audience: "t" },
        { name: "storyboard", audience: "s" },
      ]);
    });

    test("returns populated configuration when custom environment variables are provided", () => {
      const customEnv: Env = {
        ...baseEnv,
        TOKEN_TYPES: "video:v,poster:t",
        TOKEN_EXPIRATION_SECONDS: "3600",
        MUX_PLAYBACK_RESTRICTION_ID: "restr_abc123",
        CORS_ALLOW_ORIGIN: "https://myshopify.com",
      };

      const config: WorkerConfig = parseConfig(customEnv);

      expect(config.expirationSeconds).toBe(3600);
      expect(config.corsOrigin).toBe("https://myshopify.com");
      expect(config.restrictionId).toBe("restr_abc123");
      expect(config.tokenTypes).toStrictEqual([
        { name: "video", audience: "v" },
        { name: "poster", audience: "t" },
      ]);
    });

    test("trims restrictionId and sets undefined if empty or whitespace only", () => {
      const envWithEmptyRestriction: Env = {
        ...baseEnv,
        MUX_PLAYBACK_RESTRICTION_ID: "   ",
      };

      const config: WorkerConfig = parseConfig(envWithEmptyRestriction);
      expect(config.restrictionId).toBeUndefined();

      const envWithValidRestriction: Env = {
        ...baseEnv,
        MUX_PLAYBACK_RESTRICTION_ID: "  restr_xyz789  ",
      };
      const config2: WorkerConfig = parseConfig(envWithValidRestriction);
      expect(config2.restrictionId).toBe("restr_xyz789");
    });

    test("throws validation error when env is missing required credentials", () => {
      const invalidEnv = {} as unknown as Env;
      expect(() => parseConfig(invalidEnv)).toThrow(/MUX_SIGNING_KEY_ID/i);
    });
  });
});
