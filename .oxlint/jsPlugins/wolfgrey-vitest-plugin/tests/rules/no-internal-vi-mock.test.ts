import { RuleTester } from "oxlint/plugins-dev";

import { noInternalViMockRule } from "../../src/rules/no-internal-vi-mock.js";

function describe(_suiteName: string, testSuite: () => void): void {
  testSuite();
}

describe("strict-testing-plugin/no-internal-vi-mock", () => {
  const tester = new RuleTester({
    languageOptions: {
      parserOptions: {
        lang: "ts",
      },
    },
  });

  tester.run("strict-testing-plugin/no-internal-vi-mock", noInternalViMockRule, {
    valid: [
      { code: "vi.mock('@shopify/polaris', () => ({}));", filename: "tests/example.test.ts" },
      { code: "vi.spyOn(TokenService, 'verify');", filename: "tests/example.test.ts" },
      { code: "vi.mock('#shared/services', () => ({}));", filename: "src/helper.ts" },
      { code: "vi.mock('react', () => ({}));", filename: "tests/example.spec.ts" },
      { code: "other.mock('./local', () => ({}));", filename: "tests/example.test.ts" },
      { code: "vi.fn();", filename: "tests/example.test.ts" },
      { code: "vi.mock(dynamicVariable, () => ({}));", filename: "tests/example.test.ts" },
    ],
    invalid: [
      {
        code: "vi.mock('#shared/services', () => ({}));",
        filename: "tests/example.test.ts",
        errors: [{ messageId: "noInternalViMock" }],
      },
      {
        code: "vi.mock('../utils/parsers', () => ({}));",
        filename: "tests/example.test.ts",
        errors: [{ messageId: "noInternalViMock" }],
      },
      {
        code: "vi.mock('./local-helper', () => ({}));",
        filename: "tests/example.test.ts",
        errors: [{ messageId: "noInternalViMock" }],
      },
      {
        code: "vi.mock('@/components/Modal', () => ({}));",
        filename: "tests/example.spec.ts",
        errors: [{ messageId: "noInternalViMock" }],
      },
      {
        code: "vi.mock('~/utils/format', () => ({}));",
        filename: "tests/example.test.ts",
        errors: [{ messageId: "noInternalViMock" }],
      },
      {
        code: "vi.mock('api/models/token', () => ({}));",
        filename: "tests/example.test.ts",
        errors: [{ messageId: "noInternalViMock" }],
      },
      {
        code: "vi.mock('accessControl/permissions', () => ({}));",
        filename: "tests/example.test.ts",
        errors: [{ messageId: "noInternalViMock" }],
      },
    ],
  });
});
