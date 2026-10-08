import process from "node:process";

import { RuleTester } from "oxlint/plugins-dev";
import { describe } from "vitest";

import { noInternalViMockRule } from "../../../src/rules/no-internal-vi-mock.js";

describe("no-internal-vi-mock", () => {
  describe("noInternalViMockRule", () => {
    const tester = new RuleTester({
      cwd: process.cwd(),
      languageOptions: {
        parserOptions: {
          lang: "ts",
        },
      },
    });

    tester.run("no-internal-vi-mock", noInternalViMockRule, {
      valid: [
        { code: "vi.mock('@shopify/polaris', () => ({}));", filename: "tests/example.test.ts" },
        { code: "vi.mock('react', () => ({}));", filename: "tests/example.spec.ts" },
        { code: "vi.mock('node:fs', () => ({}));", filename: "tests/example.test.tsx" },
        { code: "vi.spyOn(TokenService, 'verify');", filename: "tests/example.test.ts" },
        { code: "vi.fn();", filename: "tests/example.test.ts" },
        { code: "other.mock('./local', () => ({}));", filename: "tests/example.test.ts" },
        { code: "mock('./local', () => ({}));", filename: "tests/example.test.ts" },
        { code: "vi['mock']('./local', () => ({}));", filename: "tests/example.test.ts" },
        { code: "vi.mock();", filename: "tests/example.test.ts" },
        { code: "vi.mock(dynamicVariable, () => ({}));", filename: "tests/example.test.ts" },
        { code: "vi.mock(123, () => ({}));", filename: "tests/example.test.ts" },
        { code: "vi.mock('#shared/services', () => ({}));", filename: "src/helper.ts" },
        { code: "vi.mock('./local-helper', () => ({}));", filename: "tests/setup.ts" },
        { code: "vi.mock('@/components/Modal', () => ({}));", filename: "api/actions/foo.ts" },
      ],
      invalid: [
        {
          code: "vi.mock('./local-helper', () => ({}));",
          filename: "tests/example.test.ts",
          errors: [{ messageId: "noInternalViMock" }],
        },
        {
          code: "vi.mock('../utils/parsers', () => ({}));",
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
          code: "vi.mock('#shared/services', () => ({}));",
          filename: "tests/example.test.ts",
          errors: [{ messageId: "noInternalViMock" }],
        },
        {
          code: "vi.mock('api/models/token', () => ({}));",
          filename: "tests/example.test.ts",
          errors: [{ messageId: "noInternalViMock" }],
        },
        {
          code: "vi.mock('web/components/card', () => ({}));",
          filename: "tests/example.test.tsx",
          errors: [{ messageId: "noInternalViMock" }],
        },
        {
          code: "vi.mock('shared/utils/date', () => ({}));",
          filename: "tests/example.test.ts",
          errors: [{ messageId: "noInternalViMock" }],
        },
        {
          code: "vi.mock('extensions/guard', () => ({}));",
          filename: "tests/example.spec.jsx",
          errors: [{ messageId: "noInternalViMock" }],
        },
        {
          code: "vi.mock('tests/mocks/api', () => ({}));",
          filename: "tests/example.test.mjs",
          errors: [{ messageId: "noInternalViMock" }],
        },
        {
          code: "vi.mock('test/mocks/helper', () => ({}));",
          filename: "tests/example.test.mts",
          errors: [{ messageId: "noInternalViMock" }],
        },
        {
          code: "vi.mock('bin/changelog', () => ({}));",
          filename: "tests/example.spec.js",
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
});
