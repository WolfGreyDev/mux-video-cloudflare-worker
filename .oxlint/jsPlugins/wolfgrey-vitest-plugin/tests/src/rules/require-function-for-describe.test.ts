import fs from "node:fs";
import process from "node:process";

import { RuleTester } from "oxlint/plugins-dev";
import { describe, expect, test, vi } from "vitest";

import { requireFunctionForDescribeRule } from "../../../src/rules/require-function-for-describe.js";

import type { Context, ESTree } from "@oxlint/plugins";

describe("require-function-for-describe", () => {
  describe("requireFunctionForDescribeRule", () => {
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

    tester.run("require-function-for-describe", requireFunctionForDescribeRule, {
      valid: [
        {
          code: "describe('sampleFixture', () => { describe('run', () => { test('works', () => {}); }); });",
          filename: fixtureFile,
        },
        {
          code: "describe('sampleFixture', () => { describe('options', () => { test('works', () => {}); }); });",
          filename: fixtureFile,
        },
        {
          code: "describe('sampleFixture', () => { describe('params', () => { test('works', () => {}); }); });",
          filename: fixtureFile,
        },
        {
          code: "describe('sampleFixture', () => { describe('SampleClient', () => { test('works', () => {}); }); });",
          filename: fixtureFile,
        },
        {
          code: "describe('sampleFixture', () => { describe('validateCode', () => { test('works', () => {}); }); });",
          filename: fixtureFile,
        },
        {
          code: "describe('sampleFixture', () => { describe('checkSpamLock', () => { test('works', () => {}); }); });",
          filename: fixtureFile,
        },
        {
          code: "describe('run', () => { test('works', () => {}); });",
          filename: fixtureFile,
          options: [{ depth: 0 }],
        },
        {
          code: "describe('sampleFixture', () => { describe(() => { test('works', () => {}); }); });",
          filename: fixtureFile,
        },
        {
          code: "describe('sampleFixture', () => { describe(123, () => { test('works', () => {}); }); });",
          filename: fixtureFile,
        },
        {
          code: "describe('sampleFixture', () => { describe('run', () => { describe('scenario', () => { test('works', () => {}); }); }); });",
          filename: fixtureFile,
        },
        {
          code: "describe('helper', () => { describe('orphan', () => {}); });",
          filename: "src/helper.ts",
        },
        {
          code: "describe('sampleFixture', () => { describe('internalHelper', () => { test('works', () => {}); }); });",
          filename: fixtureFile,
        },
        {
          code: "describe('sampleFixture', () => { describe('internalArrow', () => { test('works', () => {}); }); });",
          filename: fixtureFile,
        },
        {
          code: "describe('sampleFixture', () => { describe('subHelper', () => { test('works', () => {}); }); });",
          filename: fixtureFile,
        },
        {
          code: "describe('sampleFixture', () => { describe('subModule', () => { test('works', () => {}); }); });",
          filename: fixtureFile,
        },
        {
          code: "describe('sampleFixture', () => { describe('exports', () => { test('works', () => {}); }); });",
          filename: fixtureFile,
        },
        {
          code: "describe('sampleFixture', () => { describe('run', () => { test('works', () => {}); }); });",
          filename: ".oxlint/jsPlugins/wolfgrey-vitest-plugin/fixtures/sampleFixture.spec.ts",
        },
        {
          code: "describe('sampleFixture', () => { helper(); describe('run', () => { test('works', () => {}); }); });",
          filename: fixtureFile,
        },
        {
          code: "describe('sampleFixture', () => { describe('run', () => { test('works', () => {}); }); });",
          filename: fixtureFile,
          options: [
            {
              checkExports: true,
              checkInternalFunctions: true,
              checkInternalVariables: true,
              depth: 1,
            },
          ],
        },
      ],
      invalid: [
        {
          code: "describe('sampleFixture', () => { describe('orphanFunc', () => { test('works', () => {}); }); });",
          filename: fixtureFile,
          errors: [
            {
              messageId: "orphanDescribe",
              data: {
                describeName: "orphanFunc",
                sourcePath: fixtureSource,
                fileBase: "sampleFixture",
                fileName: "sampleFixture.ts",
                availableTargets: sampleTargets,
                levelLabel: "Level 1",
                nestingTemplate:
                  'describe("sampleFixture", () => {\n    describe("<functionName>", () => {\n      describe("orphanFunc", () => {\n        // tests here\n      });\n    });\n  });',
              },
            },
          ],
        },
        {
          code: "describe('nonExistent', () => { describe('orphanFunc', () => { test('works', () => {}); }); });",
          filename: "tests/api/actions/nonExistentFile12345.test.ts",
          errors: [
            {
              messageId: "orphanDescribe",
              data: {
                describeName: "orphanFunc",
                sourcePath: "api/actions/nonExistentFile12345.ts",
                fileBase: "nonExistentFile12345",
                fileName: "nonExistentFile12345.ts",
                availableTargets: "(none found)",
                levelLabel: "Level 1",
                nestingTemplate:
                  'describe("nonExistentFile12345", () => {\n    describe("<functionName>", () => {\n      describe("orphanFunc", () => {\n        // tests here\n      });\n    });\n  });',
              },
            },
          ],
        },
        {
          code: "describe('orphanFunc', () => { test('works', () => {}); });",
          filename: fixtureFile,
          options: [{ depth: 0 }],
          errors: [
            {
              messageId: "orphanDescribe",
              data: {
                describeName: "orphanFunc",
                sourcePath: fixtureSource,
                fileBase: "sampleFixture",
                fileName: "sampleFixture.ts",
                availableTargets: sampleTargets,
                levelLabel: "Root",
                nestingTemplate:
                  'describe("<functionName>", () => {\n    describe("orphanFunc", () => {\n      // tests here\n    });\n  });',
              },
            },
          ],
        },
        {
          code: "describe('sampleFixture', () => { describe('run', () => { describe('orphanLevel2', () => { test('works', () => {}); }); }); });",
          filename: fixtureFile,
          options: [{ depth: 2 }],
          errors: [
            {
              messageId: "orphanDescribe",
              data: {
                describeName: "orphanLevel2",
                sourcePath: fixtureSource,
                fileBase: "sampleFixture",
                fileName: "sampleFixture.ts",
                availableTargets: sampleTargets,
                levelLabel: "Level 2",
                nestingTemplate:
                  'describe("sampleFixture", () => {\n    describe("<functionName>", () => {\n      describe("orphanLevel2", () => {\n        // tests here\n      });\n    });\n  });',
              },
            },
          ],
        },
        {
          code: "describe('sampleFixture', () => { describe('options', () => { test('works', () => {}); }); });",
          filename: fixtureFile,
          options: [{ checkExports: false }],
          errors: [
            {
              messageId: "orphanDescribe",
              data: {
                describeName: "options",
                sourcePath: fixtureSource,
                fileBase: "sampleFixture",
                fileName: "sampleFixture.ts",
                availableTargets:
                  "run, internalHelper, checkSpamLock, internalArrow, SampleClient, validateCode, subModule, subHelper, exports",
                levelLabel: "Level 1",
                nestingTemplate:
                  'describe("sampleFixture", () => {\n    describe("<functionName>", () => {\n      describe("options", () => {\n        // tests here\n      });\n    });\n  });',
              },
            },
          ],
        },
        {
          code: "describe('sampleFixture', () => { describe('internalHelper', () => { test('works', () => {}); }); });",
          filename: fixtureFile,
          options: [{ checkInternalFunctions: false }],
          errors: [
            {
              messageId: "orphanDescribe",
              data: {
                describeName: "internalHelper",
                sourcePath: fixtureSource,
                fileBase: "sampleFixture",
                fileName: "sampleFixture.ts",
                availableTargets:
                  "run, options, params, SampleClient, checkSpamLock, internalArrow, validateCode, subModule, subHelper, exports",
                levelLabel: "Level 1",
                nestingTemplate:
                  'describe("sampleFixture", () => {\n    describe("<functionName>", () => {\n      describe("internalHelper", () => {\n        // tests here\n      });\n    });\n  });',
              },
            },
          ],
        },
        {
          code: "describe('sampleFixture', () => { describe('internalArrow', () => { test('works', () => {}); }); });",
          filename: fixtureFile,
          options: [{ checkInternalVariables: false }],
          errors: [
            {
              messageId: "orphanDescribe",
              data: {
                describeName: "internalArrow",
                sourcePath: fixtureSource,
                fileBase: "sampleFixture",
                fileName: "sampleFixture.ts",
                availableTargets:
                  "run, options, params, SampleClient, checkSpamLock, internalHelper, validateCode, subModule, subHelper, exports",
                levelLabel: "Level 1",
                nestingTemplate:
                  'describe("sampleFixture", () => {\n    describe("<functionName>", () => {\n      describe("internalArrow", () => {\n        // tests here\n      });\n    });\n  });',
              },
            },
          ],
        },
        {
          code: "describe('sampleFixture', () => { describe('exports', () => { test('works', () => {}); }); });",
          filename: fixtureFile,
          options: [{ checkReexports: false }],
          errors: [
            {
              messageId: "orphanDescribe",
              data: {
                describeName: "exports",
                sourcePath: fixtureSource,
                fileBase: "sampleFixture",
                fileName: "sampleFixture.ts",
                availableTargets:
                  "run, options, params, SampleClient, checkSpamLock, internalHelper, internalArrow, validateCode",
                levelLabel: "Level 1",
                nestingTemplate:
                  'describe("sampleFixture", () => {\n    describe("<functionName>", () => {\n      describe("exports", () => {\n        // tests here\n      });\n    });\n  });',
              },
            },
          ],
        },
      ],
    });

    test("handles non-record and invalid depth options fallback", () => {
      expect(requireFunctionForDescribeRule.create).toBeDefined();
      if (!requireFunctionForDescribeRule.create) {
        throw new Error("create method is required");
      }

      const fakeContextNonRecord = {
        filename: "tests/api/actions/cascadeSoftDelete.test.ts",
        options: ["not-an-object"],
        report: () => {},
      } as unknown as Context;
      const visitor1 = requireFunctionForDescribeRule.create(fakeContextNonRecord);
      expect(visitor1).toBeDefined();

      const fakeContextInvalidDepth = {
        filename: "tests/api/actions/cascadeSoftDelete.test.ts",
        options: [{ depth: "invalid" }],
        report: () => {},
      } as unknown as Context;
      const visitor2 = requireFunctionForDescribeRule.create(fakeContextInvalidDepth);
      expect(visitor2).toBeDefined();
    });

    test("handles re-exports: named, aliased, and edge specifiers", () => {
      const readFileSyncSpy = vi.spyOn(fs, "readFileSync").mockReturnValue(
        `
        export * from "index";
        export * from "./deep/index";
        export * from "./return";
        export * as customAlias from "./submodule";
        export { singleSymbol, aliasedSymbol as renamedSymbol, while as keywordSymbol, while, } from "./named";
        `,
      );
      const existsSyncSpy = vi.spyOn(fs, "existsSync").mockReturnValue(true);

      try {
        const create = requireFunctionForDescribeRule.create;
        if (!create) {
          throw new Error("create method is required");
        }

        const fakeContext = {
          filename: "tests/mock/reexport.test.ts",
          options: [{ checkReexports: true }],
          report: vi.fn<() => void>(),
        } as unknown as Context;

        const visitor = create(fakeContext);
        expect(visitor).toBeDefined();

        const triggerDescribe = (describeName: string): void => {
          const callNode = {
            type: "CallExpression",
            callee: { type: "Identifier", name: "describe" },
            arguments: [{ type: "Literal", value: describeName }],
          } as unknown as ESTree.CallExpression;
          const onCall = visitor.CallExpression;
          if (onCall) {
            onCall(callNode);
          }
        };

        triggerDescribe("customAlias");
        triggerDescribe("renamedSymbol");
        triggerDescribe("singleSymbol");
        triggerDescribe("index");
        triggerDescribe("deep");
        triggerDescribe("keywordSymbol");

        expect(fakeContext.report).not.toHaveBeenCalled();
      } finally {
        readFileSyncSpy.mockRestore();
        existsSyncSpy.mockRestore();
      }
    });
  });
});
