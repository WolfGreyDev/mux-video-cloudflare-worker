import { RuleTester } from "oxlint/plugins-dev";

import { globalMockCleanupRule } from "../../src/rules/global-mock-cleanup.js";

function describe(_suiteName: string, testSuite: () => void): void {
  testSuite();
}

describe("strict-testing-plugin/global-mock-cleanup", () => {
  const tester = new RuleTester({
    languageOptions: {
      parserOptions: {
        lang: "ts",
      },
    },
  });

  tester.run("strict-testing-plugin/global-mock-cleanup", globalMockCleanupRule, {
    valid: [
      { code: "vi.spyOn(foo, 'bar');", filename: "tests/example.test.ts" },
      { code: "afterEach(() => { customCleanup(); });", filename: "tests/example.test.ts" },
      { code: "vi.restoreAllMocks();", filename: "src/setup.ts" },
    ],
    invalid: [
      {
        code: "afterEach(() => { vi.restoreAllMocks(); });",
        filename: "tests/example.test.ts",
        errors: [
          {
            messageId: "forbiddenCleanup",
            data: { method: "restoreAllMocks" },
          },
        ],
      },
      {
        code: "vi.clearAllMocks();",
        filename: "tests/example.spec.ts",
        errors: [
          {
            messageId: "forbiddenCleanup",
            data: { method: "clearAllMocks" },
          },
        ],
      },
      {
        code: "vi.unstubAllGlobals();",
        filename: "tests/example.test.ts",
        errors: [
          {
            messageId: "forbiddenCleanup",
            data: { method: "unstubAllGlobals" },
          },
        ],
      },
    ],
  });
});
