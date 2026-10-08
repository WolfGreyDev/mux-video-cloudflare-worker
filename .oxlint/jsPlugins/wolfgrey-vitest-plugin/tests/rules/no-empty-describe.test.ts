import process from "node:process";

import { RuleTester } from "oxlint/plugins-dev";

import { noEmptyDescribeRule } from "../../src/rules/no-empty-describe.js";

function describe(_suiteName: string, testSuite: () => void): void {
  testSuite();
}

describe("strict-testing-plugin/no-empty-describe", () => {
  const tester = new RuleTester({
    cwd: process.cwd(),
    languageOptions: {
      parserOptions: {
        lang: "ts",
      },
    },
  });

  tester.run("strict-testing-plugin/no-empty-describe", noEmptyDescribeRule, {
    valid: [
      {
        code: "describe('myModule', () => { describe('myFunc', () => { test('works', () => {}); }); });",
        filename: "tests/api/actions/myAction.test.ts",
      },
      {
        code: "describe('myModule', () => { describe('myFunc', () => { describe('scenario', () => { it('works', () => {}); }); }); });",
        filename: "tests/api/actions/myAction.test.ts",
      },
      {
        code: "describe('myModule', () => { describe('myFunc', () => { test.skip('works', () => {}); }); });",
        filename: "tests/api/actions/myAction.test.ts",
      },
    ],
    invalid: [
      {
        code: "describe('myModule', () => { describe('emptyFunc', () => {}); });",
        filename: "tests/api/actions/myAction.test.ts",
        errors: [
          {
            messageId: "noEmptyDescribe",
            data: { describeName: "myModule" },
          },
          {
            messageId: "noEmptyDescribe",
            data: { describeName: "emptyFunc" },
          },
        ],
      },
      {
        code: "describe('myModule', () => { describe('hasTests', () => { test('passes', () => {}); }); describe('noTests', () => { const x = 1; }); });",
        filename: "tests/api/actions/myAction.test.ts",
        errors: [
          {
            messageId: "noEmptyDescribe",
            data: { describeName: "noTests" },
          },
        ],
      },
    ],
  });
});
