import process from "node:process";

import { RuleTester } from "oxlint/plugins-dev";
import { describe } from "vitest";

import { requireTestFileRule } from "../../../src/rules/require-test-file.js";

describe("require-test-file", () => {
  describe("requireTestFileRule", () => {
    const tester = new RuleTester({
      cwd: process.cwd(),
      languageOptions: {
        parserOptions: {
          lang: "ts",
        },
      },
    });

    tester.run("require-test-file", requireTestFileRule, {
      valid: [
        {
          code: "export const run = () => {};",
          filename: "api/actions/cascadeSoftDelete.ts",
        },
        {
          code: "export const syncMetadata = () => {};",
          filename: "bin/sync-metadata.ts",
        },
      ],
      invalid: [
        {
          code: "export const orphan = () => {};",
          filename: "api/actions/totallyOrphanFile12345.ts",
          errors: [
            {
              messageId: "missingTestFile",
              data: {
                testPath: "tests/api/actions/totallyOrphanFile12345.test.ts",
              },
            },
          ],
        },
        {
          code: "export const orphan = () => {};",
          filename: "custom/isolated/unmatchedOrphan.ts",
          errors: [
            {
              messageId: "missingTestFile",
              data: {
                testPath: "custom/isolated/unmatchedOrphan.test.ts",
              },
            },
          ],
        },
      ],
    });
  });
});
