import { defineRule } from "@oxlint/plugins";

import { isIdentifier, isMemberExpression } from "../utils/ast-guards.js";

import type { Context, ESTree, Rule } from "@oxlint/plugins";

const FORBIDDEN_METHODS = new Set<string>([
  "clearAllMocks",
  "clearAllTimers",
  "resetAllMocks",
  "restoreAllMocks",
  "unstubAllEnvs",
  "unstubAllGlobals",
  "useRealTimers",
]);

const TEST_FILE_PATTERN = /\.(test|spec)\.(js|ts|mjs|mts|jsx|tsx)$/;

function isTestFile(filename: string): boolean {
  return TEST_FILE_PATTERN.test(filename);
}

function isViObject(node: ESTree.Node): boolean {
  return isIdentifier(node) && node.name === "vi";
}

function getViMethodName(callee: ESTree.Node): string | null {
  if (!isMemberExpression(callee)) {
    return null;
  }
  if (!isViObject(callee.object) || !isIdentifier(callee.property)) {
    return null;
  }
  return callee.property.name;
}

function checkCallExpression(node: ESTree.CallExpression, context: Context): void {
  const methodName = getViMethodName(node.callee);
  if (methodName === null || !FORBIDDEN_METHODS.has(methodName)) {
    return;
  }
  context.report({
    node,
    messageId: "forbiddenCleanup",
    data: { method: methodName },
  });
}

export const globalMockCleanupRule: Rule = defineRule({
  meta: {
    type: "problem",
    docs: {
      description: "Disallow manual mock cleanup methods in individual test files.",
      category: "Best Practices",
    },
    schema: [],
    messages: {
      forbiddenCleanup:
        "Manual mock cleanup (vi.{{ method }}()) is forbidden in test files. Use the global setup file instead.",
    },
  },
  create(context: Context) {
    if (!isTestFile(context.filename)) {
      return {};
    }

    return {
      CallExpression(node: ESTree.CallExpression) {
        checkCallExpression(node, context);
      },
    };
  },
});
