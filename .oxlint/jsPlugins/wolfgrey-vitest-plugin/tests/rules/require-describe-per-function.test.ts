import process from "node:process";

import { RuleTester } from "oxlint/plugins-dev";

import { requireDescribePerFunctionRule } from "../../src/rules/require-describe-per-function.js";

function describe(_suiteName: string, testSuite: () => void): void {
  testSuite();
}

describe("strict-testing-plugin/require-describe-per-function", () => {
  const tester = new RuleTester({
    cwd: process.cwd(),
    languageOptions: {
      parserOptions: {
        lang: "ts",
      },
    },
  });

  tester.run(
    "strict-testing-plugin/require-describe-per-function",
    requireDescribePerFunctionRule,
    {
      valid: [
        {
          code: "export function run() {}\nexport const options = {};",
          filename: "api/actions/cascadeSoftDelete.ts",
        },
      ],
      invalid: [
        {
          code: "function unTestedInternalFn() {}\nexport function run() {}",
          filename: "api/actions/cascadeSoftDelete.ts",
          errors: [
            {
              messageId: "missingInternalDescribe",
              data: {
                name: "unTestedInternalFn",
                testFile: "tests/api/actions/cascadeSoftDelete.test.ts",
                helpText:
                  "Add 'describe(\"unTestedInternalFn\", () => { ... })' inside root 'describe(\"cascadeSoftDelete\", () => { ... })' in 'tests/api/actions/cascadeSoftDelete.test.ts'",
              },
            },
          ],
        },
        {
          code: "function unTestedInternalFn() {}\nexport function run() {}",
          filename: "api/actions/cascadeSoftDelete.ts",
          options: [{ depth: 0 }],
          errors: [
            {
              messageId: "missingInternalDescribe",
              data: {
                name: "unTestedInternalFn",
                testFile: "tests/api/actions/cascadeSoftDelete.test.ts",
                helpText:
                  "Add top-level 'describe(\"unTestedInternalFn\", () => { ... })' to 'tests/api/actions/cascadeSoftDelete.test.ts'",
              },
            },
          ],
        },
      ],
    },
  );
});
