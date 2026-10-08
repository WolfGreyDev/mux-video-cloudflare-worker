import process from "node:process";

import { RuleTester } from "oxlint/plugins-dev";

import { requireTestFileRule } from "../../src/rules/require-test-file.js";

function describe(_suiteName: string, testSuite: () => void): void {
  testSuite();
}

describe("strict-testing-plugin/require-test-file", () => {
  const tester = new RuleTester({
    cwd: process.cwd(),
    languageOptions: {
      parserOptions: {
        lang: "ts",
      },
    },
  });

  tester.run("strict-testing-plugin/require-test-file", requireTestFileRule, {
    valid: [
      {
        code: "export const run = () => {};",
        filename: "api/actions/cascadeSoftDelete.ts",
      },
    ],
    invalid: [
      {
        code: "export const orphan = () => {};",
        filename: "api/actions/totallyOrphanFile12345.ts",
        errors: [{ messageId: "missingTestFile" }],
      },
    ],
  });
});
