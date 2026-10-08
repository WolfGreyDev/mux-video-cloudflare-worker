import fs from "node:fs";
import path from "node:path";
import process from "node:process";

import { defineRule } from "@oxlint/plugins";

import { isIdentifier } from "../utils/ast-guards.js";
import { getTestFilePath } from "../utils/get-test-file-path.js";

import type { Context, ESTree, Rule } from "@oxlint/plugins";

type TargetMeta = {
  readonly node: ESTree.Node;
  readonly kind:
    | "internal function"
    | "internal variable"
    | "exported function"
    | "exported variable"
    | "exported class";
};

type RuleOptions = {
  readonly checkExports?: boolean;
  readonly checkExportedVariables?: boolean;
  readonly checkInternalFunctions?: boolean;
  readonly checkInternalVariables?: boolean;
  readonly depth?: number;
};

type MissingDescribeInfo = {
  readonly name: string;
  readonly meta: TargetMeta;
  readonly relTestFile: string;
  readonly fileBase: string;
  readonly depth: number;
};

type VerifyInfo = {
  readonly context: Context;
  readonly describeBlocks: Set<string>;
  readonly relTestFile: string;
  readonly fileBase: string;
  readonly depth: number;
};

type NamedNode = ESTree.Node & {
  readonly id?: ESTree.Node | null;
  readonly parent?: ESTree.Node;
};

const DEFAULT_DEPTH = 1;
const ZERO_DEPTH = 0;
const DESCRIBE_REGEX = /describe(?:\.[a-zA-Z0-9_]+)?\s*\(\s*[`'"](.*?)[`'"]/g;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function parseOptionBool(
  record: Record<string, unknown> | null,
  key: string,
  defaultValue = true,
): boolean {
  if (record && key in record) {
    return record[key] !== false;
  }
  return defaultValue;
}

function parseOptionNumber(
  record: Record<string, unknown> | null,
  key: string,
  defaultValue: number,
): number {
  if (record && typeof record[key] === "number") {
    return record[key];
  }
  return defaultValue;
}

function getRuleOptions(context: Context): Required<RuleOptions> {
  const first = context.options[0];
  const record = isRecord(first) ? first : null;
  return {
    checkExports: parseOptionBool(record, "checkExports", true),
    checkExportedVariables: parseOptionBool(record, "checkExportedVariables", false),
    checkInternalFunctions: parseOptionBool(record, "checkInternalFunctions", true),
    checkInternalVariables: parseOptionBool(record, "checkInternalVariables", true),
    depth: parseOptionNumber(record, "depth", DEFAULT_DEPTH),
  };
}

function isTestPath(normalized: string): boolean {
  return (
    normalized.includes("/tests/") ||
    normalized.startsWith("tests/") ||
    normalized.includes(".test.") ||
    normalized.includes(".spec.")
  );
}

function isSourceFile(filename: string): boolean {
  if (!filename.endsWith(".ts")) {
    return false;
  }
  return !isTestPath(filename.replaceAll("\\", "/"));
}

function stripComments(code: string): string {
  return code.replaceAll(/\/\*[\s\S]*?\*\/|\/\/.*/g, "");
}

function isFunctionInit(node: ESTree.Node | null | undefined): boolean {
  if (!node) {
    return false;
  }
  return node.type === "ArrowFunctionExpression" || node.type === "FunctionExpression";
}

function isNamedNode(node: ESTree.Node): node is NamedNode {
  return "id" in node;
}

type WithParent = ESTree.Node & { readonly parent?: ESTree.Node };

function hasParent(node: ESTree.Node): node is WithParent {
  return typeof node === "object" && node !== null && "parent" in node;
}

function isExported(node: ESTree.Node): boolean {
  if (!hasParent(node)) {
    return false;
  }
  return node.parent?.type === "ExportNamedDeclaration";
}

function isEligibleNamedNode(node: ESTree.Node): node is NamedNode {
  return isNamedNode(node) && isIdentifier(node.id);
}

function shouldTrackNamedDeclaration(node: ESTree.Node, check: boolean): boolean {
  if (!check || !isEligibleNamedNode(node)) {
    return false;
  }
  return !isExported(node);
}

function handleNamedDeclaration(
  node: ESTree.Node,
  targets: Map<string, TargetMeta>,
  check: boolean,
): void {
  if (shouldTrackNamedDeclaration(node, check) && isNamedNode(node) && isIdentifier(node.id)) {
    targets.set(node.id.name, { node, kind: "internal function" });
  }
}

function getDescribeBlocks(testCode: string): Set<string> {
  const blocks = new Set<string>();
  const cleanCode = stripComments(testCode);
  const regex = new RegExp(DESCRIBE_REGEX.source, DESCRIBE_REGEX.flags);
  let match = regex.exec(cleanCode);
  while (match !== null) {
    blocks.add(match[1]);
    match = regex.exec(cleanCode);
  }
  return blocks;
}

function trackInternalVariable(
  decl: ESTree.VariableDeclarator,
  targets: Map<string, TargetMeta>,
): void {
  if (isIdentifier(decl.id) && isFunctionInit(decl.init)) {
    targets.set(decl.id.name, { node: decl, kind: "internal variable" });
  }
}

function handleInternalVariable(
  node: ESTree.VariableDeclaration,
  targets: Map<string, TargetMeta>,
  checkInternalVariables: boolean,
): void {
  if (!checkInternalVariables || isExported(node)) {
    return;
  }
  for (const decl of node.declarations) {
    trackInternalVariable(decl, targets);
  }
}

function handleExportedFunction(decl: ESTree.Node, targets: Map<string, TargetMeta>): void {
  if (isNamedNode(decl) && isIdentifier(decl.id)) {
    targets.set(decl.id.name, { node: decl, kind: "exported function" });
  }
}

function handleExportedClass(decl: ESTree.Node, targets: Map<string, TargetMeta>): void {
  if (isNamedNode(decl) && isIdentifier(decl.id)) {
    targets.set(decl.id.name, { node: decl, kind: "exported class" });
  }
}

function getExportedVarKind(
  isFunc: boolean,
  options: Required<RuleOptions>,
): TargetMeta["kind"] | null {
  if (isFunc) {
    return options.checkExports ? "exported function" : null;
  }
  return options.checkExportedVariables ? "exported variable" : null;
}

function trackExportedVariable(
  decl: ESTree.VariableDeclarator,
  targets: Map<string, TargetMeta>,
  options: Required<RuleOptions>,
): void {
  if (!isIdentifier(decl.id)) {
    return;
  }
  const kind = getExportedVarKind(isFunctionInit(decl.init), options);
  if (kind) {
    targets.set(decl.id.name, { node: decl, kind });
  }
}

function handleExportedVariable(
  decl: ESTree.VariableDeclaration,
  targets: Map<string, TargetMeta>,
  options: Required<RuleOptions>,
): void {
  for (const varDecl of decl.declarations) {
    trackExportedVariable(varDecl, targets, options);
  }
}

function handleExportFunctionOrClass(
  decl: ESTree.Declaration,
  targets: Map<string, TargetMeta>,
): void {
  if (decl.type === "FunctionDeclaration") {
    handleExportedFunction(decl, targets);
  } else if (decl.type === "ClassDeclaration") {
    handleExportedClass(decl, targets);
  }
}

function handleExportDeclaration(
  decl: ESTree.Declaration,
  targets: Map<string, TargetMeta>,
  options: Required<RuleOptions>,
): void {
  if (decl.type === "VariableDeclaration") {
    handleExportedVariable(decl, targets, options);
  } else if (options.checkExports) {
    handleExportFunctionOrClass(decl, targets);
  }
}

function handleExportNamedDeclaration(
  node: ESTree.ExportNamedDeclaration,
  targets: Map<string, TargetMeta>,
  options: Required<RuleOptions>,
): void {
  if (!node.declaration) {
    return;
  }
  handleExportDeclaration(node.declaration, targets, options);
}

function getMessageId(kind: TargetMeta["kind"]): string {
  if (kind === "internal function") {
    return "missingInternalDescribe";
  }
  if (kind === "internal variable") {
    return "missingVariableDescribe";
  }
  return "missingExportDescribe";
}

function buildHelpText(info: MissingDescribeInfo): string {
  if (info.depth === ZERO_DEPTH) {
    return `Add top-level 'describe("${info.name}", () => { ... })' to '${info.relTestFile}'`;
  }
  return `Add 'describe("${info.name}", () => { ... })' inside root 'describe("${info.fileBase}", () => { ... })' in '${info.relTestFile}'`;
}

function reportMissingDescribe(context: Context, info: MissingDescribeInfo): void {
  const messageId = getMessageId(info.meta.kind);
  const helpText = buildHelpText(info);
  context.report({
    node: info.meta.node,
    messageId,
    data: {
      name: info.name,
      testFile: info.relTestFile,
      kind: info.meta.kind.replace("exported ", ""),
      helpText,
    },
  });
}

function verifyTargetDescribes(targets: Map<string, TargetMeta>, info: VerifyInfo): void {
  for (const [name, meta] of targets.entries()) {
    if (!info.describeBlocks.has(name)) {
      reportMissingDescribe(info.context, {
        name,
        meta,
        relTestFile: info.relTestFile,
        fileBase: info.fileBase,
        depth: info.depth,
      });
    }
  }
}

type CheckConfig = {
  readonly testFile: string;
  readonly options: Required<RuleOptions>;
};

function checkMissingDescribes(
  context: Context,
  targets: Map<string, TargetMeta>,
  config: CheckConfig,
): void {
  if (targets.size === 0 || !fs.existsSync(config.testFile)) {
    return;
  }
  const testCode = fs.readFileSync(config.testFile, "utf8");
  const describeBlocks = getDescribeBlocks(testCode);
  const relTestFile = path.relative(process.cwd(), config.testFile);
  const fileBase = path.parse(context.filename).name.replace(/\.(test|spec)$/, "");
  verifyTargetDescribes(targets, {
    context,
    describeBlocks,
    relTestFile,
    fileBase,
    depth: config.options.depth,
  });
}

export const requireDescribePerFunctionRule: Rule = defineRule({
  meta: {
    type: "suggestion",
    docs: {
      description: "Require a describe block in test file for each declared function/variable.",
      category: "Architecture",
    },
    schema: [
      {
        type: "object",
        properties: {
          checkExports: { type: "boolean" },
          checkExportedVariables: { type: "boolean" },
          checkInternalFunctions: { type: "boolean" },
          checkInternalVariables: { type: "boolean" },
          depth: { type: "integer", minimum: 0 },
        },
        additionalProperties: false,
      },
    ],
    messages: {
      missingInternalDescribe:
        "Missing test suite for internal function '{{ name }}'. Expected '{{ testFile }}' to contain a matching describe block.\nhelp: {{ helpText }} to group tests exercising this function (internal functions can remain unexported and be tested through caller actions).",
      missingExportDescribe:
        "Missing test suite for exported {{ kind }} '{{ name }}'. Expected '{{ testFile }}' to contain a matching describe block.\nhelp: {{ helpText }}.",
      missingVariableDescribe:
        "Missing test suite for internal variable '{{ name }}'. Expected '{{ testFile }}' to contain a matching describe block.\nhelp: {{ helpText }} to group tests exercising this variable (internal variables can remain unexported).",
    },
  },
  create(context: Context) {
    if (!isSourceFile(context.filename)) {
      return {};
    }

    const testFile = getTestFilePath(context.filename);
    const targets = new Map<string, TargetMeta>();
    const options = getRuleOptions(context);

    return {
      FunctionDeclaration(node: ESTree.Node) {
        handleNamedDeclaration(node, targets, options.checkInternalFunctions);
      },
      ClassDeclaration(node: ESTree.Node) {
        handleNamedDeclaration(node, targets, options.checkInternalFunctions);
      },
      VariableDeclaration(node: ESTree.VariableDeclaration) {
        handleInternalVariable(node, targets, options.checkInternalVariables);
      },
      ExportNamedDeclaration(node: ESTree.ExportNamedDeclaration) {
        handleExportNamedDeclaration(node, targets, options);
      },
      "Program:exit"() {
        checkMissingDescribes(context, targets, { testFile, options });
      },
    };
  },
});
