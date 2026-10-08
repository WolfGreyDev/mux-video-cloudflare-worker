import fs from "node:fs";
import path from "node:path";
import process from "node:process";

import { defineRule } from "@oxlint/plugins";

import { getTestFilePath } from "../utils/get-test-file-path.js";

import type { Context, ESTree, Rule } from "@oxlint/plugins";

function checkMissingTestFile(node: ESTree.Program, context: Context, testFilePath: string): void {
  if (fs.existsSync(testFilePath)) {
    return;
  }
  const relTestPath = path.relative(process.cwd(), testFilePath);
  context.report({
    node,
    messageId: "missingTestFile",
    data: { testPath: relTestPath },
  });
}

export const requireTestFileRule: Rule = defineRule({
  meta: {
    type: "suggestion",
    docs: {
      description: "Ensure source files have a corresponding test file.",
      category: "Architecture",
    },
    schema: [],
    messages: {
      missingTestFile:
        "Source file has no corresponding test file at '{{ testPath }}'.\nhelp: Create '{{ testPath }}' to test this source module.",
    },
  },
  create(context: Context) {
    const testFilePath = getTestFilePath(context.filename);

    return {
      Program(node: ESTree.Program) {
        checkMissingTestFile(node, context, testFilePath);
      },
    };
  },
});
