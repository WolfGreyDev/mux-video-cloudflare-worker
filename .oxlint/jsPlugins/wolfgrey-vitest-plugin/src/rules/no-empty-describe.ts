import { defineRule } from "@oxlint/plugins";

import { getStringValue, isDescribeCall, isTestCall } from "../utils/ast-guards.js";

import type { Context, ESTree, Rule } from "@oxlint/plugins";

const TEST_FILE_PATTERN = /\.(test|spec)\.(js|ts|mjs|mts|jsx|tsx)$/;

function isTestFile(filename: string): boolean {
  return TEST_FILE_PATTERN.test(filename);
}

function getDescribeTitle(node: ESTree.CallExpression): string {
  const firstArg = node.arguments[0];
  return getStringValue(firstArg) ?? "anonymous describe";
}

type DescribeFrame = {
  readonly node: ESTree.CallExpression;
  readonly title: string;
  testCount: number;
};

function recordTestInStack(stack: DescribeFrame[]): void {
  const current = stack.at(-1);
  if (current) {
    current.testCount += 1;
  }
}

function bubbleTestsToParent(stack: DescribeFrame[], count: number): void {
  const parent = stack.at(-1);
  if (parent) {
    parent.testCount += count;
  }
}

function reportEmptyDescribe(context: Context, frame: DescribeFrame): void {
  context.report({
    node: frame.node,
    messageId: "noEmptyDescribe",
    data: {
      describeName: frame.title,
    },
  });
}

function handleCallEnter(node: ESTree.CallExpression, stack: DescribeFrame[]): void {
  if (isDescribeCall(node)) {
    stack.push({
      node,
      title: getDescribeTitle(node),
      testCount: 0,
    });
  } else if (isTestCall(node)) {
    recordTestInStack(stack);
  }
}

function handleCallExit(
  node: ESTree.CallExpression,
  stack: DescribeFrame[],
  context: Context,
): void {
  if (!isDescribeCall(node)) {
    return;
  }
  const top = stack.pop();
  if (!top) {
    return;
  }
  if (top.testCount === 0) {
    reportEmptyDescribe(context, top);
  } else {
    bubbleTestsToParent(stack, top.testCount);
  }
}

function createEmptyDescribeVisitor(context: Context) {
  const stack: DescribeFrame[] = [];

  return {
    CallExpression(node: ESTree.CallExpression) {
      handleCallEnter(node, stack);
    },
    "CallExpression:exit"(node: ESTree.CallExpression) {
      handleCallExit(node, stack, context);
    },
  };
}

export const noEmptyDescribeRule: Rule = defineRule({
  meta: {
    type: "problem",
    docs: {
      description: "Disallow empty describe blocks with no tests or assertions.",
      category: "Vitest",
    },
    schema: [],
    messages: {
      noEmptyDescribe:
        "Describe block 'describe(\"{{ describeName }}\")' contains no tests.\nhelp: Every describe block must contain at least one test() or it() call.",
    },
  },
  create(context: Context) {
    if (!isTestFile(context.filename)) {
      return {};
    }
    return createEmptyDescribeVisitor(context);
  },
});
