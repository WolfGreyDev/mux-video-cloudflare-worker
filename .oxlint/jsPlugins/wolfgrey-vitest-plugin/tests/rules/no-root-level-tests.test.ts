import process from "node:process";

import { RuleTester } from "oxlint/plugins-dev";

import { noRootLevelTestsRule } from "../../src/rules/no-root-level-tests.js";

function describe(_suiteName: string, testSuite: () => void): void {
  testSuite();
}

describe("strict-testing-plugin/no-root-level-tests", () => {
  const tester = new RuleTester({
    cwd: process.cwd(),
    languageOptions: {
      parserOptions: {
        lang: "ts",
      },
    },
  });

  tester.run("strict-testing-plugin/no-root-level-tests", noRootLevelTestsRule, {
    valid: [
      {
        code: "describe('cascadeSoftDelete', () => { describe('run', () => { test('works', () => {}); }); });",
        filename: "tests/api/actions/cascadeSoftDelete.test.ts",
      },
      {
        code: "describe('cascadeSoftDelete', () => { describe('run', () => { describe('scenario', () => { it('works', () => {}); }); }); });",
        filename: "tests/api/actions/cascadeSoftDelete.test.ts",
      },
    ],
    invalid: [
      {
        code: "test('top level test without describe', () => {});",
        filename: "tests/api/actions/cascadeSoftDelete.test.ts",
        errors: [{ messageId: "noTopLevelTest" }],
      },
      {
        code: "describe('cascadeSoftDelete', () => { test('direct child test', () => {}); });",
        filename: "tests/api/actions/cascadeSoftDelete.test.ts",
        errors: [
          {
            messageId: "noRootLevelTest",
            data: {
              rootName: "cascadeSoftDelete",
              sourcePath: "api/actions/cascadeSoftDelete.ts",
            },
          },
        ],
      },
    ],
  });
});
