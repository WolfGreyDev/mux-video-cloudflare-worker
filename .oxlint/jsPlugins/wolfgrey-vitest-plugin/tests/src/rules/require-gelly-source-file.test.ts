import process from "node:process";

import { RuleTester } from "oxlint/plugins-dev";
import { describe } from "vitest";

import { requireGellySourceFileRule } from "../../../src/rules/require-gelly-source-file.js";

describe("require-gelly-source-file", () => {
  describe("requireGellySourceFileRule", () => {
    const tester = new RuleTester({
      cwd: process.cwd(),
      languageOptions: {
        parserOptions: {
          lang: "ts",
        },
      },
    });

    tester.run("require-gelly-source-file", requireGellySourceFileRule, {
      valid: [
        {
          code: "describe('campaign', () => {});",
          filename: "tests/accessControl/filters/shopify-app-users/app/campaign.test.ts",
        },
        {
          code: "describe('tier', () => {});",
          filename: "tests/accessControl/filters/shopify-storefront-customers/app/tier.test.ts",
        },
      ],
      invalid: [
        {
          code: "describe('ghost', () => {});",
          filename:
            "tests/accessControl/filters/shopify-app-users/app/completelyNonExistentGellyFile12345.test.ts",
          errors: [
            {
              messageId: "missingGellySourceFile",
              data: {
                sourcePath:
                  "accessControl/filters/shopify-app-users/app/completelyNonExistentGellyFile12345.gelly",
              },
            },
          ],
        },
        {
          code: "describe('orphan', () => {});",
          filename: "custom/isolated/unmatchedGellyOrphan.test.ts",
          errors: [
            {
              messageId: "missingGellySourceFile",
              data: {
                sourcePath: "custom/isolated/unmatchedGellyOrphan.gelly",
              },
            },
          ],
        },
      ],
    });
  });
});
