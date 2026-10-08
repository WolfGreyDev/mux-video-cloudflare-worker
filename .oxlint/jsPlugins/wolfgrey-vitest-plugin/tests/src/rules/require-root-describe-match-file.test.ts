import process from "node:process";

import { RuleTester } from "oxlint/plugins-dev";
import { describe } from "vitest";

import { requireRootDescribeMatchFileRule } from "../../../src/rules/require-root-describe-match-file.js";

describe("require-root-describe-match-file", () => {
  describe("requireRootDescribeMatchFileRule", () => {
    const tester = new RuleTester({
      cwd: process.cwd(),
      languageOptions: {
        parserOptions: {
          lang: "ts",
        },
      },
    });

    tester.run("require-root-describe-match-file", requireRootDescribeMatchFileRule, {
      valid: [
        {
          code: "describe('cascadeSoftDelete', () => { describe('run', () => { test('works', () => {}); }); });",
          filename: "tests/api/actions/cascadeSoftDelete.test.ts",
        },
        {
          code: "describe('api/actions/cascadeSoftDelete', () => { test('works', () => {}); });",
          filename: "tests/api/actions/cascadeSoftDelete.test.ts",
        },
        {
          code: "describe('cascadeSoftDelete action tests', () => { test('works', () => {}); });",
          filename: "tests/api/actions/cascadeSoftDelete.test.ts",
        },
        {
          code: "describe('api/actions/cascadeSoftDelete unit test suite', () => { test('works', () => {}); });",
          filename: "tests/api/actions/cascadeSoftDelete.test.ts",
        },
        {
          code: "describe(`cascadeSoftDelete`, () => { test('works', () => {}); });",
          filename: "tests/api/actions/cascadeSoftDelete.test.ts",
        },
        {
          code: "describe('anyName', () => {});",
          filename: "src/helper.ts",
        },
        {
          code: "describe('anyName', () => {});",
          filename: "src/index.js",
        },
        {
          code: "describe(() => { test('works', () => {}); });",
          filename: "tests/api/actions/cascadeSoftDelete.test.ts",
        },
        {
          code: "describe(123, () => { test('works', () => {}); });",
          filename: "tests/api/actions/cascadeSoftDelete.test.ts",
        },
        {
          code: "describe('cascadeSoftDelete', () => { console.log('init'); test('works', () => {}); });",
          filename: "tests/api/actions/cascadeSoftDelete.test.ts",
        },
        {
          code: "describe('example', () => { test('works', () => {}); });",
          filename: "tests/e2e/example.spec.ts",
        },
        {
          code: "describe('custom', () => { test('works', () => {}); });",
          filename: "custom/isolated/custom.test.ts",
        },
      ],
      invalid: [
        {
          code: "describe('wrongName', () => { test('works', () => {}); });",
          filename: "tests/api/actions/cascadeSoftDelete.test.ts",
          errors: [
            {
              messageId: "mismatchedRootDescribe",
              data: {
                expectedName: "cascadeSoftDelete",
                describeName: "wrongName",
              },
            },
          ],
        },
        {
          code: "test('works', () => {});",
          filename: "tests/api/actions/cascadeSoftDelete.test.ts",
          errors: [
            {
              messageId: "missingRootDescribe",
              data: { expectedName: "cascadeSoftDelete" },
            },
          ],
        },
        {
          code: "describe('cascadeSoftDelete', () => {}); describe('cascadeSoftDelete', () => {});",
          filename: "tests/api/actions/cascadeSoftDelete.test.ts",
          errors: [
            {
              messageId: "multipleRootDescribes",
              data: { expectedName: "cascadeSoftDelete" },
            },
          ],
        },
        {
          code: "describe('wrongFirst', () => {}); describe('wrongSecond', () => {});",
          filename: "tests/api/actions/cascadeSoftDelete.test.ts",
          errors: [
            {
              messageId: "mismatchedRootDescribe",
              data: {
                expectedName: "cascadeSoftDelete",
                describeName: "wrongFirst",
              },
            },
            {
              messageId: "multipleRootDescribes",
              data: { expectedName: "cascadeSoftDelete" },
            },
          ],
        },
      ],
    });
  });
});
