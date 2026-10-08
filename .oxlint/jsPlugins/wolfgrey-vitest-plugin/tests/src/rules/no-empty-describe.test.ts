import process from "node:process";

import { RuleTester } from "oxlint/plugins-dev";
import { describe, expect, test } from "vitest";

import { noEmptyDescribeRule } from "../../../src/rules/no-empty-describe.js";

import type { Context, ESTree } from "@oxlint/plugins";

describe("no-empty-describe", () => {
  describe("noEmptyDescribeRule", () => {
    const tester = new RuleTester({
      cwd: process.cwd(),
      languageOptions: {
        parserOptions: {
          lang: "ts",
        },
      },
    });

    tester.run("no-empty-describe", noEmptyDescribeRule, {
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
          code: "describe.skip('myModule', () => { describe.only('myFunc', () => { test.skip('works', () => {}); it.only('works too', () => {}); }); });",
          filename: "tests/api/actions/myAction.test.ts",
        },
        {
          code: "describe(`myModule`, () => { describe(`myFunc`, () => { test('works', () => {}); }); });",
          filename: "tests/api/actions/myAction.test.ts",
        },
        {
          code: "test('root test', () => {}); describe('myModule', () => { describe('myFunc', () => { it('works', () => {}); }); });",
          filename: "tests/api/actions/myAction.test.ts",
        },
        {
          code: "describe('emptyModule', () => {});",
          filename: "src/helper.ts",
        },
        {
          code: "describe('emptyModule', () => {});",
          filename: "tests/setup.ts",
        },
        {
          code: "describe('myModule', () => { describe('myFunc', () => { console.log('init'); beforeEach(() => {}); test('works', () => {}); }); });",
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
        {
          code: "describe('lonelyEmpty', () => {});",
          filename: "tests/example.spec.ts",
          errors: [
            {
              messageId: "noEmptyDescribe",
              data: { describeName: "lonelyEmpty" },
            },
          ],
        },
        {
          code: "describe(() => {});",
          filename: "tests/example.test.ts",
          errors: [
            {
              messageId: "noEmptyDescribe",
              data: { describeName: "anonymous describe" },
            },
          ],
        },
        {
          code: "describe(123, () => {});",
          filename: "tests/example.test.ts",
          errors: [
            {
              messageId: "noEmptyDescribe",
              data: { describeName: "anonymous describe" },
            },
          ],
        },
        {
          code: "describe(`templateSuite`, () => {});",
          filename: "tests/example.test.ts",
          errors: [
            {
              messageId: "noEmptyDescribe",
              data: { describeName: "templateSuite" },
            },
          ],
        },
        {
          code: "describe.skip('skippedEmpty', () => {});",
          filename: "tests/example.test.ts",
          errors: [
            {
              messageId: "noEmptyDescribe",
              data: { describeName: "skippedEmpty" },
            },
          ],
        },
      ],
    });

    test("handles describe exit when stack is empty", () => {
      expect(noEmptyDescribeRule.create).toBeDefined();
      if (!noEmptyDescribeRule.create) {
        throw new Error("create method is required");
      }

      const reports: unknown[] = [];
      const fakeContext = {
        filename: "tests/example.test.ts",
        report: (reportObj: unknown) => {
          reports.push(reportObj);
        },
      } as unknown as Context;

      const visitor = noEmptyDescribeRule.create(fakeContext);
      const exitHandler = (visitor as Record<string, (node: ESTree.CallExpression) => void>)[
        "CallExpression:exit"
      ];
      const describeCall = {
        type: "CallExpression",
        callee: { type: "Identifier", name: "describe" },
        arguments: [],
      } as unknown as ESTree.CallExpression;

      exitHandler(describeCall);
      expect(reports).toHaveLength(0);
    });
  });
});
