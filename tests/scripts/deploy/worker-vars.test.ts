import { describe, expect, test } from "vitest";

import {
  buildWranglerVarArguments,
  resolveCorsVar,
  resolveDeployArguments,
  resolveExpirationVar,
} from "../../../scripts/deploy/worker-vars.js";

import type { AccountWorkerConfig } from "../../../scripts/types.js";

describe("worker-vars", () => {
  describe("resolveExpirationVar", () => {
    test("returns empty array when expiration is undefined", () => {
      expect(resolveExpirationVar(undefined)).toStrictEqual([]);
    });

    test("returns --var argument when numeric expiration is provided", () => {
      expect(resolveExpirationVar(3600)).toStrictEqual(["--var", "TOKEN_EXPIRATION_SECONDS:3600"]);
    });

    test("returns --var argument when string expiration is provided", () => {
      expect(resolveExpirationVar("1800")).toStrictEqual([
        "--var",
        "TOKEN_EXPIRATION_SECONDS:1800",
      ]);
    });
  });

  describe("resolveCorsVar", () => {
    test("returns empty array when corsOrigin is undefined or empty", () => {
      expect(resolveCorsVar(undefined)).toStrictEqual([]);
      expect(resolveCorsVar("")).toStrictEqual([]);
    });

    test("returns --var argument when valid corsOrigin is provided", () => {
      expect(resolveCorsVar("https://example.com")).toStrictEqual([
        "--var",
        "CORS_ALLOW_ORIGIN:https://example.com",
      ]);
    });
  });

  describe("buildWranglerVarArguments", () => {
    test("returns empty array when workerConfig is undefined or empty", () => {
      expect(buildWranglerVarArguments(undefined)).toStrictEqual([]);
      expect(buildWranglerVarArguments({})).toStrictEqual([]);
    });

    test("returns --var flags for token_expiration_seconds and cors_allow_origin", () => {
      const workerConfig: AccountWorkerConfig = {
        token_expiration_seconds: 3600,
        cors_allow_origin: "https://example.com",
      };
      expect(buildWranglerVarArguments(workerConfig)).toStrictEqual([
        "--var",
        "TOKEN_EXPIRATION_SECONDS:3600",
        "--var",
        "CORS_ALLOW_ORIGIN:https://example.com",
      ]);
    });
  });

  describe("resolveDeployArguments", () => {
    test("prepends worker vars to passThroughArguments", () => {
      const workerConfig: AccountWorkerConfig = {
        token_expiration_seconds: 3600,
      };
      const result = resolveDeployArguments(["--dry-run"], workerConfig);
      expect(result).toStrictEqual(["--var", "TOKEN_EXPIRATION_SECONDS:3600", "--dry-run"]);
    });

    test("returns original passThroughArguments when workerConfig is undefined", () => {
      const result = resolveDeployArguments(["--dry-run"], undefined);
      expect(result).toStrictEqual(["--dry-run"]);
    });
  });
});
