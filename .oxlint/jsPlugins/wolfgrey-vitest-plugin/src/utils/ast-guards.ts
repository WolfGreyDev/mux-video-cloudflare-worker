import type { Node as BaseNode, ESTree } from "@oxlint/plugins";

export type Node =
  | ESTree.Node
  | BaseNode
  | { readonly type: string; readonly [key: string]: unknown };
export type Identifier =
  | ESTree.IdentifierName
  | ESTree.IdentifierReference
  | ESTree.BindingIdentifier
  | ESTree.LabelIdentifier;
export type MemberExpression = ESTree.MemberExpression;
export type CallExpression = ESTree.CallExpression;
export type Literal =
  | ESTree.StringLiteral
  | ESTree.NumericLiteral
  | ESTree.BooleanLiteral
  | ESTree.NullLiteral
  | ESTree.BigIntLiteral
  | ESTree.RegExpLiteral;

function isNode(
  node: Node | null | undefined,
): node is Node & { readonly type: string; readonly value?: unknown } {
  return typeof node === "object" && node !== null && "type" in node;
}

export function isIdentifier(node: Node | null | undefined): node is Identifier {
  return isNode(node) && node.type === "Identifier";
}

export function isMemberExpression(node: Node | null | undefined): node is MemberExpression {
  return isNode(node) && node.type === "MemberExpression";
}

export function isCallExpression(node: Node | null | undefined): node is CallExpression {
  return isNode(node) && node.type === "CallExpression";
}

export function isStringLiteral(
  node: Node | null | undefined,
): node is Literal & { value: string } {
  return isNode(node) && node.type === "Literal" && typeof node.value === "string";
}

function stepCallee(node: ESTree.Node): ESTree.Node | null {
  if (isMemberExpression(node)) {
    return node.object;
  }
  if (isCallExpression(node)) {
    return node.callee;
  }
  return null;
}

export function getRootCallee(node: ESTree.Node | null | undefined): ESTree.Node | null {
  if (!node) {
    return null;
  }
  let curr: ESTree.Node = node;
  let next = stepCallee(curr);
  while (next !== null) {
    curr = next;
    next = stepCallee(curr);
  }
  return curr;
}

export function isDescribeCall(node: ESTree.CallExpression): boolean {
  const root = getRootCallee(node.callee);
  return isIdentifier(root) && root.name === "describe";
}

export function isTestCall(node: ESTree.CallExpression): boolean {
  const root = getRootCallee(node.callee);
  return isIdentifier(root) && (root.name === "test" || root.name === "it");
}

function isRecordWithProperty(obj: unknown, prop: string): obj is Record<string, unknown> {
  return typeof obj === "object" && obj !== null && prop in obj;
}

function getCookedValue(valObj: Record<string, unknown>): string | null {
  if (typeof valObj.cooked === "string") {
    return valObj.cooked;
  }
  return null;
}

function getRawValue(valObj: Record<string, unknown>): string | null {
  if (typeof valObj.raw === "string") {
    return valObj.raw;
  }
  return null;
}

function getTemplateValue(valObj: unknown): string | null {
  if (!isRecordWithProperty(valObj, "cooked") && !isRecordWithProperty(valObj, "raw")) {
    return null;
  }
  return getCookedValue(valObj) ?? getRawValue(valObj);
}

function getTemplateElementValue(elem: unknown): string | null {
  if (isRecordWithProperty(elem, "value")) {
    return getTemplateValue(elem.value);
  }
  return null;
}

export function isTemplateLiteral(node: Node | null | undefined): node is ESTree.TemplateLiteral {
  return isNode(node) && node.type === "TemplateLiteral";
}

function getLiteralString(node: ESTree.Node): string | null {
  if (isStringLiteral(node)) {
    return node.value;
  }
  return null;
}

function getTemplateLiteralString(node: ESTree.Node): string | null {
  if (!isTemplateLiteral(node)) {
    return null;
  }
  if (node.expressions.length > 0 || node.quasis.length !== 1) {
    return null;
  }
  return getTemplateElementValue(node.quasis[0]);
}

export function getStringValue(node: ESTree.Node | null | undefined): string | null {
  if (!node) {
    return null;
  }
  return getLiteralString(node) ?? getTemplateLiteralString(node);
}
