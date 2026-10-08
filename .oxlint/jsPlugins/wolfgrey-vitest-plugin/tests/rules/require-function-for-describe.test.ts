import process from "node:process";

import { RuleTester } from "oxlint/plugins-dev";

import { requireFunctionForDescribeRule } from "../../src/rules/require-function-for-describe.js";

function describe(_suiteName: string, testSuite: () => void): void {
  testSuite();
}

describe("strict-testing-plugin/require-function-for-describe", () => {
  const tester = new RuleTester({
    cwd: process.cwd(),
    languageOptions: {
      parserOptions: {
        lang: "ts",
      },
    },
  });

  const fixtureFile = ".oxlint/jsPlugins/wolfgrey-vitest-plugin/fixtures/sampleFixture.test.ts";
  const fixtureSource = ".oxlint/jsPlugins/wolfgrey-vitest-plugin/fixtures/sampleFixture.ts";

  const sampleTargets =
    "run, options, params, SampleClient, checkSpamLock, internalHelper, internalArrow, validateCode, subModule, subHelper, exports";

  tester.run(
    "strict-testing-plugin/require-function-for-describe",
    requireFunctionForDescribeRule,
    {
      valid: [
        {
          code: "describe('sampleFixture', () => { describe('run', () => {}); });",
          filename: fixtureFile,
        },
        {
          code: "describe('sampleFixture', () => { describe('run', () => { describe('bug fix for expired cursor', () => {}); }); });",
          filename: fixtureFile,
        },
        {
          code: "describe('run', () => {});",
          filename: fixtureFile,
          options: [{ depth: 0 }],
        },
      ],
      invalid: [
        {
          code: "describe('sampleFixture', () => { describe('completelyMadeUpFunction12345', () => {}); });",
          filename: fixtureFile,
          errors: [
            {
              messageId: "orphanDescribe",
              data: {
                describeName: "completelyMadeUpFunction12345",
                sourcePath: fixtureSource,
                fileBase: "sampleFixture",
                fileName: "sampleFixture.ts",
                availableTargets: sampleTargets,
                levelLabel: "Level 1",
                nestingTemplate:
                  'describe("sampleFixture", () => {\n    describe("<functionName>", () => {\n      describe("completelyMadeUpFunction12345", () => {\n        // tests here\n      });\n    });\n  });',
              },
            },
          ],
        },
        {
          code: "describe('completelyMadeUpFunction12345', () => {});",
          filename: fixtureFile,
          options: [{ depth: 0 }],
          errors: [
            {
              messageId: "orphanDescribe",
              data: {
                describeName: "completelyMadeUpFunction12345",
                sourcePath: fixtureSource,
                fileBase: "sampleFixture",
                fileName: "sampleFixture.ts",
                availableTargets: sampleTargets,
                levelLabel: "Root",
                nestingTemplate:
                  'describe("<functionName>", () => {\n    describe("completelyMadeUpFunction12345", () => {\n      // tests here\n    });\n  });',
              },
            },
          ],
        },
      ],
    },
  );
});
