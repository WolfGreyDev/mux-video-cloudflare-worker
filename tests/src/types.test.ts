import { describe, expect, test } from "vitest";

import type { Env, TokenMapping, WorkerConfig } from "@/types.js";

describe("types", () => {
  describe("WorkerConfig", () => {
    test("allows creating valid WorkerConfig structures", () => {
      const mapping: TokenMapping = { name: "playback", audience: "v" };
      const config: WorkerConfig = {
        tokenTypes: [mapping],
        expirationSeconds: 3600,
        corsOrigin: "*",
      };
      expect(config.tokenTypes).toStrictEqual([mapping]);
      expect(config.expirationSeconds).toBe(3600);
      expect(config.corsOrigin).toBe("*");
    });
  });

  describe("Env", () => {
    test("allows creating valid Env structures", () => {
      const env: Env = {
        MUX_SIGNING_KEY_ID: "key",
        MUX_PRIVATE_KEY: "secret",
      };
      expect(env.MUX_SIGNING_KEY_ID).toBe("key");
      expect(env.MUX_PRIVATE_KEY).toBe("secret");
    });
  });
});
