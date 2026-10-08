import path from "node:path";
import process from "node:process";

import { describe, expect, test } from "vitest";

import { getTestFilePath } from "../../../src/utils/get-test-file-path.js";

describe("get-test-file-path", () => {
  describe("getTestFilePath", () => {
    test("resolves test file path for mapped workspace root with absolute path", () => {
      const sourcePath = "/app/api/actions/verify.ts";
      const expected = path.resolve("/app", "tests", "api/actions", "verify.test.ts");
      expect(getTestFilePath(sourcePath)).toBe(expected);
    });

    test("resolves test file path for relative path starting with root", () => {
      const sourcePath = "api/actions/verify.ts";
      const expected = path.resolve(process.cwd(), "tests", "api/actions", "verify.test.ts");
      expect(getTestFilePath(sourcePath)).toBe(expected);
    });

    test("resolves test path across all target roots", () => {
      const roots = ["accessControl", "api", "bin", "extensions", "shared", "web"] as const;
      for (const root of roots) {
        const source = `/app/${root}/index.ts`;
        const expected = path.resolve("/app", "tests", root, "index.test.ts");
        expect(getTestFilePath(source)).toBe(expected);
      }
    });

    test("preserves JSX/TSX and other extensions", () => {
      const sourcePath = "/app/web/components/Button.tsx";
      const expected = path.resolve("/app", "tests", "web/components", "Button.test.tsx");
      expect(getTestFilePath(sourcePath)).toBe(expected);
    });

    test("normalizes Windows backslashes in source path", () => {
      const sourcePath = String.raw`shared\utils\format.ts`;
      const expected = path.resolve(process.cwd(), "tests", "shared/utils", "format.test.ts");
      expect(getTestFilePath(sourcePath)).toBe(expected);
    });

    test("falls back to co-located test path for unmapped root", () => {
      const unmappedSource = "/app/other/helper.ts";
      const expected = path.join("/app/other", "helper.test.ts");
      expect(getTestFilePath(unmappedSource)).toBe(expected);
    });

    test("falls back to co-located test path for relative unmapped file", () => {
      const unmappedSource = "random/folder/file.ts";
      const expected = path.join("random/folder", "file.test.ts");
      expect(getTestFilePath(unmappedSource)).toBe(expected);
    });
  });
});
