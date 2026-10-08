import fs from "node:fs";
import path from "node:path";
import process from "node:process";

import { defineRule } from "@oxlint/plugins";

import { getStringValue, isDescribeCall } from "../utils/ast-guards.js";
import { getSourceFilePath } from "../utils/get-source-file-path.js";

import type { Context, ESTree, Rule } from "@oxlint/plugins";

type RuleOptions = {
  readonly checkExports?: boolean;
  readonly checkInternalFunctions?: boolean;
  readonly checkInternalVariables?: boolean;
  readonly checkReexports?: boolean;
  readonly depth?: number;
};

type ValidationContext = {
  readonly context: Context;
  readonly targets: Set<string>;
  readonly relSourcePath: string;
  readonly fileBase: string;
  readonly fileName: string;
  readonly targetDepth: number;
};

const DEFAULT_DEPTH = 1;
const EXPORT_REGEX =
  /export\s+(?:async\s+)?(?:const|let|var|function|class|type|interface)\s+([a-zA-Z0-9_]+)/g;
const FUNCTION_REGEX = /(?:^|\n)(?:export\s+)?(?:async\s+)?function\s+([a-zA-Z0-9_]+)/g;
const ARROW_REGEX =
  /(?:^|\n)(?:export\s+)?(?:const|let|var)\s+([a-zA-Z0-9_]+)\s*=\s*(?:async\s*)?(?:<[^>]*>\s*)?(?:\([^)]*\)|[a-zA-Z0-9_]+)\s*(?::(?:(?!const|let|var|export)[\s\S])*?)?\s*=>/g;
const FN_EXPR_REGEX =
  /(?:^|\n)(?:export\s+)?(?:const|let|var)\s+([a-zA-Z0-9_]+)\s*=\s*(?:async\s*)?(?:<[^>]*>\s*)?function/g;
const CLASS_REGEX = /(?:^|\n)(?:export\s+)?(?:default\s+)?class\s+([a-zA-Z0-9_]+)/g;
const METHOD_REGEX =
  /(?:^|\n)\s*(?:static\s+)?(?:async\s+)?(?:get\s+|set\s+)?([a-zA-Z0-9_]+)\s*(?:<[^>]*>)?\s*\([^)]*\)\s*(?::\s*[^{]+)?\s*\{/g;
const REEXPORT_ALL_REGEX = /export\s+\*\s+(?:as\s+([a-zA-Z0-9_]+)\s+)?from\s+['"]([^'"]+)['"]/g;
const REEXPORT_NAMED_REGEX = /export\s*\{([^}]+)\}\s*from/g;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function parseOptionBool(record: Record<string, unknown> | null, key: string): boolean {
  if (record && key in record) {
    return record[key] !== false;
  }
  return true;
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
    checkExports: parseOptionBool(record, "checkExports"),
    checkInternalFunctions: parseOptionBool(record, "checkInternalFunctions"),
    checkInternalVariables: parseOptionBool(record, "checkInternalVariables"),
    checkReexports: parseOptionBool(record, "checkReexports"),
    depth: parseOptionNumber(record, "depth", DEFAULT_DEPTH),
  };
}

function isTestFile(filename: string): boolean {
  return filename.endsWith(".test.ts") || filename.endsWith(".spec.ts");
}

const RESERVED_KEYWORDS = new Set([
  "if",
  "while",
  "for",
  "switch",
  "catch",
  "with",
  "return",
  "throw",
  "finally",
]);

function stripComments(code: string): string {
  return code.replaceAll(/\/\*[\s\S]*?\*\/|\/\/.*/g, "");
}

function collectRegexMatches(sourceCode: string, regex: RegExp, targets: Set<string>): void {
  const reg = new RegExp(regex.source, regex.flags);
  let match = reg.exec(sourceCode);
  while (match !== null) {
    if (!RESERVED_KEYWORDS.has(match[1])) {
      targets.add(match[1]);
    }
    match = reg.exec(sourceCode);
  }
}

function collectVariables(sourceCode: string, checkVariables: boolean, targets: Set<string>): void {
  if (!checkVariables) {
    return;
  }
  collectRegexMatches(sourceCode, ARROW_REGEX, targets);
  collectRegexMatches(sourceCode, FN_EXPR_REGEX, targets);
}

function collectFunctions(
  sourceCode: string,
  options: Required<RuleOptions>,
  targets: Set<string>,
): void {
  if (options.checkExports) {
    collectRegexMatches(sourceCode, EXPORT_REGEX, targets);
  }
  if (options.checkInternalFunctions) {
    collectRegexMatches(sourceCode, FUNCTION_REGEX, targets);
  }
}

const PENULTIMATE_OFFSET = 2;

function resolveIndexSegment(segments: string[]): string {
  if (segments.length < PENULTIMATE_OFFSET) {
    return "index";
  }
  return segments.at(-PENULTIMATE_OFFSET)!;
}

function extractModuleNameFromSpecifier(specifier: string): string {
  const clean = specifier.replace(/\.[a-zA-Z0-9]+$/, "").replace(/\/+$/, "");
  const segments = clean.split("/").filter(Boolean);
  const last = segments.at(-1)!;
  return last === "index" ? resolveIndexSegment(segments) : last;
}

function resolveWildcardName(alias: string | undefined, specifier: string): string {
  if (alias) {
    return alias;
  }
  return extractModuleNameFromSpecifier(specifier);
}

function addWildcardReexportMatch(match: RegExpExecArray, targets: Set<string>): void {
  const name = resolveWildcardName(match[1], match[2]);
  if (name && !RESERVED_KEYWORDS.has(name)) {
    targets.add(name);
  }
}

function collectWildcardReexports(sourceCode: string, targets: Set<string>): boolean {
  const reg = new RegExp(REEXPORT_ALL_REGEX.source, REEXPORT_ALL_REGEX.flags);
  let match = reg.exec(sourceCode);
  let found = false;
  while (match !== null) {
    found = true;
    addWildcardReexportMatch(match, targets);
    match = reg.exec(sourceCode);
  }
  return found;
}

function extractSymbolName(raw: string): string {
  const asParts = raw.trim().split(/\s+as\s+/);
  const name = asParts[1] ?? asParts[0];
  return name.trim();
}

function addNamedSymbol(symbolText: string, targets: Set<string>): void {
  const name = extractSymbolName(symbolText);
  if (name && !RESERVED_KEYWORDS.has(name)) {
    targets.add(name);
  }
}

function collectNamedClauseSymbols(clause: string, targets: Set<string>): void {
  const parts = clause.split(",");
  for (const part of parts) {
    addNamedSymbol(part, targets);
  }
}

function processNamedMatch(match: RegExpExecArray, targets: Set<string>): void {
  collectNamedClauseSymbols(match[1], targets);
}

function collectNamedReexports(sourceCode: string, targets: Set<string>): boolean {
  const reg = new RegExp(REEXPORT_NAMED_REGEX.source, REEXPORT_NAMED_REGEX.flags);
  let match = reg.exec(sourceCode);
  let found = false;
  while (match !== null) {
    found = true;
    processNamedMatch(match, targets);
    match = reg.exec(sourceCode);
  }
  return found;
}

function collectReexports(
  sourceCode: string,
  options: Required<RuleOptions>,
  targets: Set<string>,
): void {
  if (!options.checkReexports) {
    return;
  }
  const hasWildcard = collectWildcardReexports(sourceCode, targets);
  const hasNamed = collectNamedReexports(sourceCode, targets);
  if (hasWildcard || hasNamed) {
    targets.add("exports");
  }
}

function collectSourceTargets(sourceCode: string, options: Required<RuleOptions>): Set<string> {
  const targets = new Set<string>();
  const cleanCode = stripComments(sourceCode);
  collectFunctions(cleanCode, options, targets);
  collectVariables(cleanCode, options.checkInternalVariables, targets);
  collectRegexMatches(cleanCode, CLASS_REGEX, targets);
  collectRegexMatches(cleanCode, METHOD_REGEX, targets);
  collectReexports(cleanCode, options, targets);
  return targets;
}

function extractFileTargets(sourceFilePath: string, options: Required<RuleOptions>): Set<string> {
  if (!fs.existsSync(sourceFilePath)) {
    return new Set<string>();
  }
  const sourceCode = fs.readFileSync(sourceFilePath, "utf8");
  return collectSourceTargets(sourceCode, options);
}

function getDescribeName(node: ESTree.CallExpression): string | null {
  const firstArg = node.arguments[0];
  return getStringValue(firstArg);
}

function formatAvailableTargets(targets: Set<string>): string {
  if (targets.size === 0) {
    return "(none found)";
  }
  return [...targets].join(", ");
}

function buildNestingTemplate(info: ValidationContext, describeName: string): string {
  if (info.targetDepth === 0) {
    return `describe("<functionName>", () => {\n    describe("${describeName}", () => {\n      // tests here\n    });\n  });`;
  }
  return `describe("${info.fileBase}", () => {\n    describe("<functionName>", () => {\n      describe("${describeName}", () => {\n        // tests here\n      });\n    });\n  });`;
}

function validateDescribe(node: ESTree.CallExpression, info: ValidationContext): void {
  const describeName = getDescribeName(node);
  if (!describeName || info.targets.has(describeName)) {
    return;
  }
  const levelLabel = info.targetDepth === 0 ? "Root" : `Level ${info.targetDepth}`;
  const nestingTemplate = buildNestingTemplate(info, describeName);
  info.context.report({
    node,
    messageId: "orphanDescribe",
    data: {
      describeName,
      sourcePath: info.relSourcePath,
      fileBase: info.fileBase,
      fileName: info.fileName,
      availableTargets: formatAvailableTargets(info.targets),
      levelLabel,
      nestingTemplate,
    },
  });
}

function createDescribeVisitor(info: ValidationContext) {
  let depth = 0;
  return {
    CallExpression(node: ESTree.CallExpression) {
      if (!isDescribeCall(node)) {
        return;
      }
      if (depth === info.targetDepth) {
        validateDescribe(node, info);
      }
      depth += 1;
    },
    "CallExpression:exit"(node: ESTree.CallExpression) {
      if (isDescribeCall(node)) {
        depth -= 1;
      }
    },
  };
}

function buildValidationContext(context: Context): ValidationContext {
  const sourceFilePath = getSourceFilePath(context.filename);
  const options = getRuleOptions(context);
  const targets = extractFileTargets(sourceFilePath, options);
  const relSourcePath = path.relative(process.cwd(), sourceFilePath);
  const fileBase = path.parse(sourceFilePath).name.replace(/\.(test|spec)$/, "");
  const fileName = path.basename(sourceFilePath);
  return {
    context,
    targets,
    relSourcePath,
    fileBase,
    fileName,
    targetDepth: options.depth,
  };
}

export const requireFunctionForDescribeRule: Rule = defineRule({
  meta: {
    type: "suggestion",
    docs: {
      description:
        "Ensure unit describe blocks in test files correspond to real declarations in the source module.",
      category: "Architecture",
    },
    schema: [
      {
        type: "object",
        properties: {
          checkExports: { type: "boolean" },
          checkInternalFunctions: { type: "boolean" },
          checkInternalVariables: { type: "boolean" },
          checkReexports: { type: "boolean" },
          depth: { type: "integer", minimum: 0 },
        },
        additionalProperties: false,
      },
    ],
    messages: {
      orphanDescribe:
        "{{ levelLabel }} describe block 'describe(\"{{ describeName }}\")' does not match any function or class in '{{ sourcePath }}'.\nhelp: {{ levelLabel }} describe blocks are reserved for unit declarations. If this is a scenario, edge case, or bug fix, nest it inside the corresponding function's describe block:\n\n  {{ nestingTemplate }}\n\nAvailable declarations in {{ fileName }}: {{ availableTargets }}",
    },
  },
  create(context: Context) {
    if (!isTestFile(context.filename)) {
      return {};
    }
    const info = buildValidationContext(context);
    return createDescribeVisitor(info);
  },
});
