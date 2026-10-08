import process from "node:process";

import { RuleTester } from "oxlint/plugins-dev";
import { describe } from "vitest";

import { requireSourceFileRule } from "../../../src/rules/require-source-file.js";

describe("require-source-file", () => {
  describe("requireSourceFileRule", () => {
    const tester = new RuleTester({
      cwd: process.cwd(),
      languageOptions: {
        parserOptions: {
          lang: "ts",
        },
      },
    });

    tester.run("require-source-file", requireSourceFileRule, {
      valid: [
        {
          code: "describe('cascadeSoftDelete', () => {});",
          filename: "tests/api/actions/cascadeSoftDelete.test.ts",
        },
        {
          code: "describe('syncMetadata', () => {});",
          filename: "tests/bin/sync-metadata.test.ts",
        },
      ],
      invalid: [
        {
          code: "describe('ghost', () => {});",
          filename: "tests/api/actions/completelyNonExistentFile12345.test.ts",
          errors: [
            {
              messageId: "missingSourceFile",
              data: {
                sourcePath: "api/actions/completelyNonExistentFile12345.ts",
              },
            },
          ],
        },
        {
          code: "describe('orphan', () => {});",
          filename: "custom/isolated/unmatchedOrphan.test.ts",
          errors: [
            {
              messageId: "missingSourceFile",
              data: {
                sourcePath: "custom/isolated/unmatchedOrphan.ts",
              },
            },
          ],
        },
      ],
    });
  });
});
