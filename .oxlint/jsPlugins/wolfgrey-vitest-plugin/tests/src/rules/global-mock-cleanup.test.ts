import process from "node:process";

import { RuleTester } from "oxlint/plugins-dev";
import { describe } from "vitest";

import { globalMockCleanupRule } from "../../../src/rules/global-mock-cleanup.js";

describe("global-mock-cleanup", () => {
  describe("globalMockCleanupRule", () => {
    const tester = new RuleTester({
      cwd: process.cwd(),
      languageOptions: {
        parserOptions: {
          lang: "ts",
        },
      },
    });

    tester.run("global-mock-cleanup", globalMockCleanupRule, {
      valid: [
        { code: "vi.spyOn(foo, 'bar');", filename: "tests/example.test.ts" },
        { code: "vi.fn();", filename: "tests/example.test.ts" },
        { code: "vi.mock('react');", filename: "tests/example.test.ts" },
        { code: "afterEach(() => { customCleanup(); });", filename: "tests/example.test.ts" },
        { code: "other.restoreAllMocks();", filename: "tests/example.test.ts" },
        { code: "restoreAllMocks();", filename: "tests/example.test.ts" },
        { code: "vi['restoreAllMocks']();", filename: "tests/example.test.ts" },
        { code: "vi.restoreAllMocks();", filename: "src/setup.ts" },
        { code: "vi.clearAllMocks();", filename: "tests/setup.ts" },
        { code: "vi.resetAllMocks();", filename: "api/actions/user.ts" },
        { code: "vi.unstubAllEnvs();", filename: ".oxlint/rules/foo.ts" },
        { code: "vi.unstubAllGlobals();", filename: "shared/services/amex.ts" },
        { code: "vi.clearAllTimers();", filename: "web/root.tsx" },
        { code: "vi.useRealTimers();", filename: "extensions/guard.ts" },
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
          code: "vi.resetAllMocks();",
          filename: "tests/example.test.tsx",
          errors: [
            {
              messageId: "forbiddenCleanup",
              data: { method: "resetAllMocks" },
            },
          ],
        },
        {
          code: "vi.unstubAllEnvs();",
          filename: "tests/example.spec.js",
          errors: [
            {
              messageId: "forbiddenCleanup",
              data: { method: "unstubAllEnvs" },
            },
          ],
        },
        {
          code: "vi.unstubAllGlobals();",
          filename: "tests/example.test.jsx",
          errors: [
            {
              messageId: "forbiddenCleanup",
              data: { method: "unstubAllGlobals" },
            },
          ],
        },
        {
          code: "vi.clearAllTimers();",
          filename: "tests/example.test.mjs",
          errors: [
            {
              messageId: "forbiddenCleanup",
              data: { method: "clearAllTimers" },
            },
          ],
        },
        {
          code: "vi.useRealTimers();",
          filename: "tests/example.spec.mts",
          errors: [
            {
              messageId: "forbiddenCleanup",
              data: { method: "useRealTimers" },
            },
          ],
        },
        {
          code: "beforeEach(() => { vi.clearAllMocks(); });",
          filename: "tests/example.test.ts",
          errors: [
            {
              messageId: "forbiddenCleanup",
              data: { method: "clearAllMocks" },
            },
          ],
        },
      ],
    });
  });
});
