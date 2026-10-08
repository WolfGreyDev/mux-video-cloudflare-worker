import process from "node:process";

import { RuleTester } from "oxlint/plugins-dev";

import { requireRootDescribeMatchFileRule } from "../../src/rules/require-root-describe-match-file.js";

function describe(_suiteName: string, testSuite: () => void): void {
  testSuite();
}

describe("strict-testing-plugin/require-root-describe-match-file", () => {
  const tester = new RuleTester({
    cwd: process.cwd(),
    languageOptions: {
      parserOptions: {
        lang: "ts",
      },
    },
  });

  tester.run(
    "strict-testing-plugin/require-root-describe-match-file",
    requireRootDescribeMatchFileRule,
    {
      valid: [
        {
          code: "describe('cascadeSoftDelete', () => {});",
          filename: "tests/api/actions/cascadeSoftDelete.test.ts",
        },
        {
          code: "describe('cascadeSoftDelete Global Action', () => {});",
          filename: "tests/api/actions/cascadeSoftDelete.test.ts",
        },
        {
          code: "describe('api/actions/cascadeSoftDelete', () => {});",
          filename: "tests/api/actions/cascadeSoftDelete.test.ts",
        },
      ],
      invalid: [
        {
          code: "describe('completelyUnrelatedName', () => {});",
          filename: "tests/api/actions/cascadeSoftDelete.test.ts",
          errors: [
            {
              messageId: "mismatchedRootDescribe",
              data: {
                expectedName: "cascadeSoftDelete",
                describeName: "completelyUnrelatedName",
              },
            },
          ],
        },
        {
          code: "test('lonely test without describe', () => {});",
          filename: "tests/api/actions/cascadeSoftDelete.test.ts",
          errors: [
            {
              messageId: "missingRootDescribe",
              data: {
                expectedName: "cascadeSoftDelete",
              },
            },
          ],
        },
        {
          code: "describe('cascadeSoftDelete', () => {}); describe('cascadeSoftDelete', () => {});",
          filename: "tests/api/actions/cascadeSoftDelete.test.ts",
          errors: [
            {
              messageId: "multipleRootDescribes",
              data: {
                expectedName: "cascadeSoftDelete",
              },
            },
          ],
        },
      ],
    },
  );
});
