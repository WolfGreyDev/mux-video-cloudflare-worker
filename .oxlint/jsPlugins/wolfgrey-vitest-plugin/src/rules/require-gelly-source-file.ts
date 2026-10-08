import fs from "node:fs";
import path from "node:path";
import process from "node:process";

import { defineRule } from "@oxlint/plugins";

import { getGellySourceFilePath } from "../utils/get-gelly-source-file-path.js";

import type { Context, ESTree, Rule } from "@oxlint/plugins";

function checkMissingGellySourceFile(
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
    messageId: "missingGellySourceFile",
    data: { sourcePath: relSourcePath },
  });
}

export const requireGellySourceFileRule: Rule = defineRule({
  meta: {
    type: "suggestion",
    docs: {
      description: "Ensure Gelly test files have a corresponding .gelly source file.",
      category: "Architecture",
    },
    schema: [],
    messages: {
      missingGellySourceFile:
        "Test file has no corresponding Gelly source file at '{{ sourcePath }}'.\nhelp: Verify the test file location or create '{{ sourcePath }}'.",
    },
  },
  create(context: Context) {
    const sourceFilePath = getGellySourceFilePath(context.filename);

    return {
      Program(node: ESTree.Program) {
        checkMissingGellySourceFile(node, context, sourceFilePath);
      },
    };
  },
});
