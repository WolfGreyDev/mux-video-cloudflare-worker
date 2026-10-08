import path from "node:path";
import process from "node:process";

import { describe, expect, test } from "vitest";

import { getGellySourceFilePath } from "../../../src/utils/get-gelly-source-file-path.js";

describe("get-gelly-source-file-path", () => {
  describe("getGellySourceFilePath", () => {
    test("resolves gelly source file path from test file path with /tests/ slash", () => {
      const testPath = "/app/tests/accessControl/filters/shopify-app-users/app/campaign.test.ts";
      const expected = path.resolve(
        "/app",
        "accessControl/filters/shopify-app-users/app",
        "campaign.gelly",
      );
      expect(getGellySourceFilePath(testPath)).toBe(expected);
    });

    test("resolves gelly source file path from relative test file path starting with tests/", () => {
      const testPath = "tests/accessControl/filters/shopify-app-users/app/campaign.test.ts";
      const expected = path.resolve(
        process.cwd(),
        "accessControl/filters/shopify-app-users/app",
        "campaign.gelly",
      );
      expect(getGellySourceFilePath(testPath)).toBe(expected);
    });

    test("handles .spec suffix and strips it", () => {
      const testPath = "/app/tests/accessControl/filters/unauthenticated/app/tier.spec.ts";
      const expected = path.resolve(
        "/app",
        "accessControl/filters/unauthenticated/app",
        "tier.gelly",
      );
      expect(getGellySourceFilePath(testPath)).toBe(expected);
    });

    test("normalizes Windows backslashes", () => {
      const testPath = String.raw`tests\accessControl\filters\shopify-app-users\shopify\shopifyOrder.test.ts`;
      const expected = path.resolve(
        process.cwd(),
        "accessControl/filters/shopify-app-users/shopify",
        "shopifyOrder.gelly",
      );
      expect(getGellySourceFilePath(testPath)).toBe(expected);
    });

    test("falls back to co-located gelly source path when tests marker is not found", () => {
      const testPath = "/app/custom/filters/sample.test.ts";
      const expected = path.join("/app/custom/filters", "sample.gelly");
      expect(getGellySourceFilePath(testPath)).toBe(expected);
    });
  });
});
