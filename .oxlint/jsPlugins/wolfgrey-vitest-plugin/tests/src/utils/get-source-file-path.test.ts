import path from "node:path";
import process from "node:process";

import { describe, expect, test } from "vitest";

import { getSourceFilePath } from "../../../src/utils/get-source-file-path.js";

describe("get-source-file-path", () => {
  describe("getSourceFilePath", () => {
    test("resolves source file path from test file path with /tests/ slash", () => {
      const testPath = "/app/tests/api/actions/verify.test.ts";
      const expected = path.resolve("/app", "api/actions", "verify.ts");
      expect(getSourceFilePath(testPath)).toBe(expected);
    });

    test("resolves source file path from relative test file path starting with tests/", () => {
      const testPath = "tests/web/components/Button.test.tsx";
      const expected = path.resolve(process.cwd(), "web/components", "Button.tsx");
      expect(getSourceFilePath(testPath)).toBe(expected);
    });

    test("handles .spec suffix and strips it", () => {
      const testPath = "/app/tests/web/routes/dashboard.spec.tsx";
      const expected = path.resolve("/app", "web/routes", "dashboard.tsx");
      expect(getSourceFilePath(testPath)).toBe(expected);
    });

    test("normalizes Windows backslashes", () => {
      const testPath = String.raw`tests\extensions\amex-guard\index.test.ts`;
      const expected = path.resolve(process.cwd(), "extensions/amex-guard", "index.ts");
      expect(getSourceFilePath(testPath)).toBe(expected);
    });

    test("resolves across all workspace domains (api, web, extensions, shared, bin, accessControl)", () => {
      expect(getSourceFilePath("/app/tests/api/index.test.ts")).toBe(
        path.resolve("/app", "api", "index.ts"),
      );
      expect(getSourceFilePath("/app/tests/web/index.test.tsx")).toBe(
        path.resolve("/app", "web", "index.tsx"),
      );
      expect(getSourceFilePath("/app/tests/extensions/guard.test.ts")).toBe(
        path.resolve("/app", "extensions", "guard.ts"),
      );
      expect(getSourceFilePath("/app/tests/shared/utils.test.ts")).toBe(
        path.resolve("/app", "shared", "utils.ts"),
      );
      expect(getSourceFilePath("/app/tests/bin/sync.test.ts")).toBe(
        path.resolve("/app", "bin", "sync.ts"),
      );
      expect(getSourceFilePath("/app/tests/accessControl/perms.test.ts")).toBe(
        path.resolve("/app", "accessControl", "perms.ts"),
      );
    });

    test("falls back to co-located source path when tests marker is not found", () => {
      const testPath = "/app/other/helper.test.ts";
      const expected = path.join("/app/other", "helper.ts");
      expect(getSourceFilePath(testPath)).toBe(expected);
    });

    test("falls back to co-located source path for non-test file extensions without marker", () => {
      const testPath = "src/utils/math.ts";
      const expected = path.join("src/utils", "math.ts");
      expect(getSourceFilePath(testPath)).toBe(expected);
    });
  });
});
