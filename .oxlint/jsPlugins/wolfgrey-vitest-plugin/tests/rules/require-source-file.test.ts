import process from "node:process";

import { RuleTester } from "oxlint/plugins-dev";

import { requireSourceFileRule } from "../../src/rules/require-source-file.js";

function describe(_suiteName: string, testSuite: () => void): void {
  testSuite();
}

describe("strict-testing-plugin/require-source-file", () => {
  const tester = new RuleTester({
    cwd: process.cwd(),
    languageOptions: {
      parserOptions: {
        lang: "ts",
      },
    },
  });

  tester.run("strict-testing-plugin/require-source-file", requireSourceFileRule, {
    valid: [
      {
        code: "describe('run', () => {});",
        filename: "tests/api/actions/cascadeSoftDelete.test.ts",
      },
    ],
    invalid: [
      {
        code: "describe('ghost', () => {});",
        filename: "tests/api/actions/completelyNonExistentFile12345.test.ts",
        errors: [{ messageId: "missingSourceFile" }],
      },
    ],
  });
});
