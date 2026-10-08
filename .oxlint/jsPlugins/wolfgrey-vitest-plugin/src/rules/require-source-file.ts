import fs from "node:fs";
import path from "node:path";
import process from "node:process";

import { defineRule } from "@oxlint/plugins";

import { getSourceFilePath } from "../utils/get-source-file-path.js";

import type { Context, ESTree, Rule } from "@oxlint/plugins";

function checkMissingSourceFile(
  node: ESTree.Program,
  context: Context,
  sourceFilePath: string,
): void {
  if (fs.existsSync(sourceFilePath)) {
    return;
  }
  const relSourcePath = path.relative(process.cwd(), sourceFilePath);
  context.report({
    node,
    messageId: "missingSourceFile",
    data: { sourcePath: relSourcePath },
  });
}

export const requireSourceFileRule: Rule = defineRule({
  meta: {
    type: "suggestion",
    docs: {
      description: "Ensure test files have a corresponding source file.",
      category: "Architecture",
    },
    schema: [],
    messages: {
      missingSourceFile:
        "Test file has no corresponding source file at '{{ sourcePath }}'.\nhelp: Verify the test file location or create '{{ sourcePath }}'.",
    },
  },
  create(context: Context) {
    const sourceFilePath = getSourceFilePath(context.filename);

    return {
      Program(node: ESTree.Program) {
        checkMissingSourceFile(node, context, sourceFilePath);
      },
    };
  },
});
