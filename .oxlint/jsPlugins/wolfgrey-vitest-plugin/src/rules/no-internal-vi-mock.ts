import { defineRule } from "@oxlint/plugins";

import { isIdentifier, isMemberExpression, isStringLiteral } from "../utils/ast-guards.js";

import type { Context, ESTree, Rule } from "@oxlint/plugins";

const INTERNAL_ROOTS: readonly string[] = [
  "@/",
  "~/",
  "#",
  "src/",
  "scripts/",
  "tests/",
  "test/",
];

const TEST_FILE_PATTERN = /\.(test|spec)\.(js|ts|mjs|mts|jsx|tsx)$/;

function isTestFile(filename: string): boolean {
  return TEST_FILE_PATTERN.test(filename);
}

function isRelativeImport(importPath: string): boolean {
  return importPath.startsWith("./") || importPath.startsWith("../");
}

function isInternalModule(importPath: string): boolean {
  if (isRelativeImport(importPath)) {
    return true;
  }
  return INTERNAL_ROOTS.some((root) => importPath.startsWith(root));
}

function isViObject(node: ESTree.Node): boolean {
  return isIdentifier(node) && node.name === "vi";
}

function isMockProperty(node: ESTree.Node): boolean {
  return isIdentifier(node) && node.name === "mock";
}

function isViMockCall(callee: ESTree.Node): boolean {
  if (!isMemberExpression(callee)) {
    return false;
  }
  return isViObject(callee.object) && isMockProperty(callee.property);
}

function reportInternalModule(node: ESTree.CallExpression, context: Context): void {
  context.report({
    node,
    messageId: "noInternalViMock",
  });
}

function checkCallExpression(node: ESTree.CallExpression, context: Context): void {
  if (!isViMockCall(node.callee)) {
    return;
  }
  const firstArg = node.arguments[0];
  if (!isStringLiteral(firstArg)) {
    return;
  }
  if (isInternalModule(firstArg.value)) {
    reportInternalModule(node, context);
  }
}

export const noInternalViMockRule: Rule = defineRule({
  meta: {
    type: "problem",
    docs: {
      description:
        "Disallow mocking internal application modules with vi.mock() to prevent ESM cache poisoning.",
      category: "Best Practices",
    },
    schema: [],
    messages: {
      noInternalViMock:
        "Internal modules cannot be mocked with vi.mock() as it poisons the shared ESM cache. Use vi.spyOn() instead.",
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
