import path from "node:path";
import process from "node:process";

import { defineRule } from "@oxlint/plugins";

import { getStringValue, isDescribeCall } from "../utils/ast-guards.js";
import { getSourceFilePath } from "../utils/get-source-file-path.js";

import type { Context, ESTree, Rule } from "@oxlint/plugins";

const ROOT_DEPTH = 0;
const TEST_FILE_PATTERN = /\.(test|spec)\.(js|ts|mjs|mts|jsx|tsx)$/;

function isTestFile(filename: string): boolean {
  return TEST_FILE_PATTERN.test(filename);
}

function getDescribeTitle(node: ESTree.CallExpression): string | null {
  const firstArg = node.arguments[0];
  return getStringValue(firstArg);
}

function getExpectedBaseName(sourceFilePath: string): string {
  const parsed = path.parse(sourceFilePath);
  return parsed.name.replace(/\.(test|spec)$/, "");
}

function getRelSourceNoExt(sourceFilePath: string): string {
  const relPath = path.relative(process.cwd(), sourceFilePath);
  const parsed = path.parse(relPath);
  return path.join(parsed.dir, parsed.name).replaceAll("\\", "/");
}

function isTitleMatching(title: string, cleanBase: string, relNoExt: string): boolean {
  if (title === cleanBase || title === relNoExt) {
    return true;
  }
  const basePrefix = `${cleanBase} `;
  const relPrefix = `${relNoExt} `;
  return title.startsWith(basePrefix) || title.startsWith(relPrefix);
}

type RootCheckContext = {
  readonly context: Context;
  readonly cleanBase: string;
  readonly relNoExt: string;
};

function validateRootDescribe(node: ESTree.CallExpression, ctx: RootCheckContext): void {
  const title = getDescribeTitle(node);
  if (!title) {
    return;
  }
  if (!isTitleMatching(title, ctx.cleanBase, ctx.relNoExt)) {
    ctx.context.report({
      node,
      messageId: "mismatchedRootDescribe",
      data: {
        expectedName: ctx.cleanBase,
        describeName: title,
      },
    });
  }
}

function reportMissingRoot(ctx: RootCheckContext, node: ESTree.Program): void {
  ctx.context.report({
    node,
    messageId: "missingRootDescribe",
    data: { expectedName: ctx.cleanBase },
  });
}

function reportMultipleRoots(node: ESTree.CallExpression, ctx: RootCheckContext): void {
  ctx.context.report({
    node,
    messageId: "multipleRootDescribes",
    data: { expectedName: ctx.cleanBase },
  });
}

function buildCheckContext(context: Context): RootCheckContext {
  const sourceFilePath = getSourceFilePath(context.filename);
  const cleanBase = getExpectedBaseName(sourceFilePath);
  const relNoExt = getRelSourceNoExt(sourceFilePath);
  return { context, cleanBase, relNoExt };
}

function checkRootCount(count: number, ctx: RootCheckContext, node: ESTree.Program): void {
  if (count === 0) {
    reportMissingRoot(ctx, node);
  }
}

function handleRootDescribe(
  node: ESTree.CallExpression,
  ctx: RootCheckContext,
  rootCount: number,
): void {
  if (rootCount === 1) {
    validateRootDescribe(node, ctx);
  } else {
    reportMultipleRoots(node, ctx);
  }
}

function createRootVisitor(ctx: RootCheckContext) {
  let depth = 0;
  let rootCount = 0;

  return {
    CallExpression(node: ESTree.CallExpression) {
      if (!isDescribeCall(node)) {
        return;
      }
      if (depth === ROOT_DEPTH) {
        rootCount += 1;
        handleRootDescribe(node, ctx, rootCount);
      }
      depth += 1;
    },
    "CallExpression:exit"(node: ESTree.CallExpression) {
      if (isDescribeCall(node)) {
        depth -= 1;
      }
    },
    "Program:exit"(node: ESTree.Program) {
      checkRootCount(rootCount, ctx, node);
    },
  };
}

export const requireRootDescribeMatchFileRule: Rule = defineRule({
  meta: {
    type: "suggestion",
    docs: {
      description: "Ensure the top-level describe block in a test matches the source file name.",
      category: "Architecture",
    },
    schema: [],
    messages: {
      mismatchedRootDescribe:
        "Root describe block must match the source file name '{{ expectedName }}'. Got 'describe(\"{{ describeName }}\")'.\nhelp: Change the top-level describe to 'describe(\"{{ expectedName }}\", () => { ... })'.",
      missingRootDescribe:
        "Test file must contain a root describe block matching the source file name '{{ expectedName }}'.\nhelp: Wrap tests in 'describe(\"{{ expectedName }}\", () => { ... })'.",
      multipleRootDescribes:
        "Test file must contain exactly one root describe block matching '{{ expectedName }}'. Found additional top-level describe block.\nhelp: Combine all tests under a single root 'describe(\"{{ expectedName }}\", () => { ... })' block.",
    },
  },
  create(context: Context) {
    if (!isTestFile(context.filename)) {
      return {};
    }
    const ctx = buildCheckContext(context);
    return createRootVisitor(ctx);
  },
});
