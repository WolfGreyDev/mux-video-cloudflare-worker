import path from "node:path";
import process from "node:process";

import { defineRule } from "@oxlint/plugins";

import { getStringValue, isDescribeCall, isTestCall } from "../utils/ast-guards.js";
import { getSourceFilePath } from "../utils/get-source-file-path.js";

import type { Context, ESTree, Rule } from "@oxlint/plugins";

const ZERO_DEPTH = 0;
const ROOT_DEPTH = 1;
const TEST_FILE_PATTERN = /\.(test|spec)\.(js|ts|mjs|mts|jsx|tsx)$/;

function isTestFile(filename: string): boolean {
  return TEST_FILE_PATTERN.test(filename);
}

function getDescribeTitle(node: ESTree.CallExpression): string {
  const firstArg = node.arguments[0];
  return getStringValue(firstArg) ?? "root";
}

type RuleInfo = {
  readonly context: Context;
  readonly relSourcePath: string;
  readonly fileBase: string;
};

type DepthState = {
  readonly depth: number;
  readonly rootName: string;
};

function getRuleInfo(context: Context): RuleInfo {
  const sourceFilePath = getSourceFilePath(context.filename);
  const relSourcePath = path.relative(process.cwd(), sourceFilePath);
  const fileBase = path.parse(sourceFilePath).name.replace(/\.(test|spec)$/, "");
  return { context, relSourcePath, fileBase };
}

function reportRootTest(node: ESTree.CallExpression, info: RuleInfo, rootName: string): void {
  info.context.report({
    node,
    messageId: "noRootLevelTest",
    data: {
      rootName,
      sourcePath: info.relSourcePath,
    },
  });
}

function reportTopLevelTest(node: ESTree.CallExpression, info: RuleInfo): void {
  info.context.report({
    node,
    messageId: "noTopLevelTest",
    data: {
      fileBase: info.fileBase,
    },
  });
}

function checkTestCallDepth(node: ESTree.CallExpression, state: DepthState, info: RuleInfo): void {
  if (state.depth === ZERO_DEPTH) {
    reportTopLevelTest(node, info);
  } else if (state.depth === ROOT_DEPTH) {
    reportRootTest(node, info, state.rootName);
  }
}

function createNoRootVisitor(info: RuleInfo) {
  let depth = 0;
  let rootName = "";

  return {
    CallExpression(node: ESTree.CallExpression) {
      if (isDescribeCall(node)) {
        if (depth === ZERO_DEPTH) {
          rootName = getDescribeTitle(node);
        }
        depth += 1;
      } else if (isTestCall(node)) {
        checkTestCallDepth(node, { depth, rootName }, info);
      }
    },
    "CallExpression:exit"(node: ESTree.CallExpression) {
      if (isDescribeCall(node)) {
        depth -= 1;
        if (depth === ZERO_DEPTH) {
          rootName = "";
        }
      }
    },
  };
}

export const noRootLevelTestsRule: Rule = defineRule({
  meta: {
    type: "suggestion",
    docs: {
      description:
        "Forbid test() or it() directly in root describe without a unit describe wrapper.",
      category: "Architecture",
    },
    schema: [],
    messages: {
      noRootLevelTest:
        "Tests cannot be placed directly inside root describe('{{ rootName }}'). Tests must be grouped inside a unit describe for the function or class they exercise.\nhelp: Wrap this test in a describe block for the function or class it exercises in '{{ sourcePath }}', e.g.: describe(\"<functionName>\", () => { test(...) }).",
      noTopLevelTest:
        'Tests cannot be placed outside a describe block.\nhelp: Wrap tests in \'describe("{{ fileBase }}", () => { describe("<functionName>", () => { ... }) })\'.',
    },
  },
  create(context: Context) {
    if (!isTestFile(context.filename)) {
      return {};
    }
    const info = getRuleInfo(context);
    return createNoRootVisitor(info);
  },
});
