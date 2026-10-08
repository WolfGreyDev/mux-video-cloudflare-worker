import process from "node:process";

import { RuleTester } from "oxlint/plugins-dev";
import { describe } from "vitest";

import { noRootLevelTestsRule } from "../../../src/rules/no-root-level-tests.js";

describe("no-root-level-tests", () => {
  describe("noRootLevelTestsRule", () => {
    const tester = new RuleTester({
      cwd: process.cwd(),
      languageOptions: {
        parserOptions: {
          lang: "ts",
        },
      },
    });

    tester.run("no-root-level-tests", noRootLevelTestsRule, {
      valid: [
        {
          code: "describe('cascadeSoftDelete', () => { describe('run', () => { test('works', () => {}); }); });",
          filename: "tests/api/actions/cascadeSoftDelete.test.ts",
        },
        {
          code: "describe('cascadeSoftDelete', () => { describe('run', () => { describe('scenario', () => { it('works', () => {}); }); }); });",
          filename: "tests/api/actions/cascadeSoftDelete.test.ts",
        },
        {
          code: "describe.skip('cascadeSoftDelete', () => { describe.only('run', () => { test.skip('works', () => {}); it.only('works', () => {}); }); });",
          filename: "tests/api/actions/cascadeSoftDelete.test.ts",
        },
        {
          code: "describe(`cascadeSoftDelete`, () => { describe(`run`, () => { test('works', () => {}); }); });",
          filename: "tests/api/actions/cascadeSoftDelete.test.ts",
        },
        {
          code: "describe('cascadeSoftDelete', () => { describe('run', () => { console.log('test'); test('works', () => {}); }); });",
          filename: "tests/api/actions/cascadeSoftDelete.test.ts",
        },
        {
          code: "test('standalone', () => {});",
          filename: "src/helper.ts",
        },
        {
          code: "describe('setup', () => { test('direct', () => {}); });",
          filename: "tests/setup.ts",
        },
      ],
      invalid: [
        {
          code: "test('top level test without describe', () => {});",
          filename: "tests/api/actions/cascadeSoftDelete.test.ts",
          errors: [
            {
              messageId: "noTopLevelTest",
              data: { fileBase: "cascadeSoftDelete" },
            },
          ],
        },
        {
          code: "it('top level it without describe', () => {});",
          filename: "tests/api/actions/cascadeSoftDelete.test.ts",
          errors: [
            {
              messageId: "noTopLevelTest",
              data: { fileBase: "cascadeSoftDelete" },
            },
          ],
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
        {
          code: "describe('cascadeSoftDelete', () => { it('direct child it', () => {}); });",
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
        {
          code: "describe(() => { test('child test in anonymous root', () => {}); });",
          filename: "tests/api/actions/cascadeSoftDelete.test.ts",
          errors: [
            {
              messageId: "noRootLevelTest",
              data: {
                rootName: "root",
                sourcePath: "api/actions/cascadeSoftDelete.ts",
              },
            },
          ],
        },
        {
          code: "describe(`cascadeSoftDelete`, () => { test('direct child', () => {}); });",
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
});
