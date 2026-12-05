import { generateKeyPairSync } from "node:crypto";
import { beforeAll, describe, expect, test } from "vitest";

import {
  buildTokenClaims,
  createMuxClient,
  resolveSignType,
  signSingleToken,
  signTokens,
} from "@/signer.js";

import type { Env, TokenMapping, WorkerConfig } from "@/types.js";

function base64UrlDecode(str: string): string {
  let base64 = str.replaceAll("-", "+").replaceAll("_", "/");
  while (base64.length % 4 !== 0) {
    base64 += "=";
  }
  return atob(base64);
}

describe("signer", () => {
  let privateKeyPem: string;
  let baseEnv: Env;
  let baseConfig: WorkerConfig;

  beforeAll(() => {
    const { privateKey } = generateKeyPairSync("rsa", {
      modulusLength: 2048,
      publicKeyEncoding: { type: "spki", format: "pem" },
      privateKeyEncoding: { type: "pkcs8", format: "pem" },
    });
    privateKeyPem = privateKey;

    baseEnv = {
      MUX_SIGNING_KEY_ID: "signing-key-test-id",
      MUX_PRIVATE_KEY: privateKeyPem,
    };

    baseConfig = {
      tokenTypes: [
        { name: "playback", audience: "v" },
        { name: "thumbnail", audience: "t" },
        { name: "storyboard", audience: "s" },
      ],
      expirationSeconds: 7200,
      corsOrigin: "*",
      restrictionId: undefined,
      ticketSecrets: [],
    };
  });

  function decodeJwtPayload(jwt: string): Record<string, unknown> {
    const part = jwt.split(".")[1];
    if (!part) {
      throw new Error("Invalid JWT token format");
    }
    const decoded = base64UrlDecode(part);
    return JSON.parse(decoded) as Record<string, unknown>;
  }

  function decodeJwtHeader(jwt: string): Record<string, unknown> {
    const part = jwt.split(".")[0];
    if (!part) {
      throw new Error("Invalid JWT token format");
    }
    const decoded = base64UrlDecode(part);
    return JSON.parse(decoded) as Record<string, unknown>;
  }

  describe("buildTokenClaims", () => {
    test("returns empty object when restrictionId is undefined", () => {
      expect(buildTokenClaims(undefined)).toStrictEqual({});
    });

    test("returns object with playback_restriction_id when restrictionId is provided", () => {
      expect(buildTokenClaims("restriction-abc-123")).toStrictEqual({
        playback_restriction_id: "restriction-abc-123",
      });
    });
  });

  describe("resolveSignType", () => {
    test("maps standard audience codes and aliases", () => {
      expect(resolveSignType("v")).toBe("video");
      expect(resolveSignType("video")).toBe("video");
      expect(resolveSignType("t")).toBe("thumbnail");
      expect(resolveSignType("thumbnail")).toBe("thumbnail");
      expect(resolveSignType("s")).toBe("storyboard");
      expect(resolveSignType("storyboard")).toBe("storyboard");
      expect(resolveSignType("d")).toBe("drm_license");
      expect(resolveSignType("drm_license")).toBe("drm_license");
      expect(resolveSignType("g")).toBe("gif");
      expect(resolveSignType("gif")).toBe("gif");
      expect(resolveSignType("stats")).toBe("stats");
    });

    test("falls back to video for default audience and unknown codes", () => {
      expect(resolveSignType("unknown")).toBe("video");
      expect(resolveSignType("")).toBe("video");
    });
  });

  describe("createMuxClient", () => {
    test("creates Mux instance with provided signing key credentials", () => {
      const client = createMuxClient(baseEnv.MUX_SIGNING_KEY_ID, baseEnv.MUX_PRIVATE_KEY);
      expect(client).toBeDefined();
      expect(client.jwt).toBeDefined();
    });
  });

  describe("signSingleToken", () => {
    test("signs a single token with expected claims and returns entry tuple", async () => {
      const mux = createMuxClient(baseEnv.MUX_SIGNING_KEY_ID, baseEnv.MUX_PRIVATE_KEY);
      const mapping: TokenMapping = { name: "playback", audience: "v" };
      const [name, token] = await signSingleToken(
        { mux, videoId: "test-video-id", config: baseConfig },
        mapping,
      );

      expect(name).toBe("playback");
      expect(token).toBeTypeOf("string");

      const header = decodeJwtHeader(token);
      expect(header).toStrictEqual({
        alg: "RS256",
        typ: "JWT",
      });

      const payload = decodeJwtPayload(token);
      expect(payload["sub"]).toBe("test-video-id");
      expect(payload["aud"]).toBe("v");
      expect(payload["kid"]).toBe("signing-key-test-id");
      expect(payload["exp"]).toBeTypeOf("number");
    });
  });

  describe("signTokens", () => {
    test("generates signed tokens for each configured token type", async () => {
      const videoId = "002yP12s3xXN9bV8U6Q7dC";
      const tokens = await signTokens(videoId, baseConfig, baseEnv);

      expect(Object.keys(tokens)).toStrictEqual(["playback", "thumbnail", "storyboard"]);

      for (const mapping of baseConfig.tokenTypes) {
        const token = tokens[mapping.name];
        expect(token).toBeTypeOf("string");

        const payload = decodeJwtPayload(token!);
        expect(payload["sub"]).toBe(videoId);
        expect(payload["aud"]).toBe(mapping.audience);
        expect(payload["kid"]).toBe("signing-key-test-id");
        expect(payload["playback_restriction_id"]).toBeUndefined();
      }
    });

    test("includes playback_restriction_id claim when configured", async () => {
      const videoId = "002yP12s3xXN9bV8U6Q7dC";
      const configWithRestriction: WorkerConfig = {
        ...baseConfig,
        restrictionId: "restr_pontus_wine_club",
      };

      const tokens = await signTokens(videoId, configWithRestriction, baseEnv);
      const playbackToken = tokens["playback"];
      expect(playbackToken).toBeTypeOf("string");

      const payload = decodeJwtPayload(playbackToken!);
      expect(payload["playback_restriction_id"]).toBe("restr_pontus_wine_club");
    });

    test("throws an error when private key is invalid", async () => {
      const invalidEnv: Env = {
        MUX_SIGNING_KEY_ID: "key-123",
        MUX_PRIVATE_KEY: "not-a-valid-pem-key",
      };

      await expect(signTokens("test-vid", baseConfig, invalidEnv)).rejects.toThrow(/key/i);
    });
  });
});
