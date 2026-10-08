import { describe, expect, test } from "vitest";

import {
  getRootCallee,
  getStringValue,
  isCallExpression,
  isDescribeCall,
  isIdentifier,
  isMemberExpression,
  isStringLiteral,
  isTemplateLiteral,
  isTestCall,
} from "../../../src/utils/ast-guards.js";

import type { ESTree } from "@oxlint/plugins";
import type { Node } from "../../../src/utils/ast-guards.js";

describe("ast-guards", () => {
  describe("isIdentifier", () => {
    test("returns true for Identifier node", () => {
      const node: Node = { type: "Identifier", name: "foo" };
      expect(isIdentifier(node)).toBe(true);
    });

    test("returns false for non-Identifier node", () => {
      const node: Node = { type: "Literal", value: "foo" };
      expect(isIdentifier(node)).toBe(false);
    });

    test("returns false for null and undefined", () => {
      expect(isIdentifier(null)).toBe(false);
      expect(isIdentifier(undefined)).toBe(false);
    });

    test("returns false for non-node objects and primitives", () => {
      const emptyObj: unknown = {};
      const strVal: unknown = "identifier";
      const numVal: unknown = 123;
      expect(isIdentifier(emptyObj as Node)).toBe(false);
      expect(isIdentifier(strVal as Node)).toBe(false);
      expect(isIdentifier(numVal as Node)).toBe(false);
    });
  });

  describe("isMemberExpression", () => {
    test("returns true for MemberExpression node", () => {
      const node: Node = {
        type: "MemberExpression",
        object: { type: "Identifier", name: "a" },
        property: { type: "Identifier", name: "b" },
        computed: false,
        optional: false,
      };
      expect(isMemberExpression(node)).toBe(true);
    });

    test("returns false for non-MemberExpression node", () => {
      const node: Node = { type: "Identifier", name: "foo" };
      expect(isMemberExpression(node)).toBe(false);
    });

    test("returns false for null and undefined", () => {
      expect(isMemberExpression(null)).toBe(false);
      expect(isMemberExpression(undefined)).toBe(false);
    });

    test("returns false for non-node objects and primitives", () => {
      const emptyObj: unknown = {};
      const boolVal: unknown = true;
      expect(isMemberExpression(emptyObj as Node)).toBe(false);
      expect(isMemberExpression(boolVal as Node)).toBe(false);
    });
  });

  describe("isCallExpression", () => {
    test("returns true for CallExpression node", () => {
      const node: Node = {
        type: "CallExpression",
        callee: { type: "Identifier", name: "foo" },
        arguments: [],
        optional: false,
      };
      expect(isCallExpression(node)).toBe(true);
    });

    test("returns false for non-CallExpression node", () => {
      const node: Node = { type: "Identifier", name: "foo" };
      expect(isCallExpression(node)).toBe(false);
    });

    test("returns false for null and undefined", () => {
      expect(isCallExpression(null)).toBe(false);
      expect(isCallExpression(undefined)).toBe(false);
    });

    test("returns false for non-node objects and primitives", () => {
      const emptyObj: unknown = {};
      const numVal: unknown = 42;
      expect(isCallExpression(emptyObj as Node)).toBe(false);
      expect(isCallExpression(numVal as Node)).toBe(false);
    });
  });

  describe("isStringLiteral", () => {
    test("returns true for string Literal node", () => {
      const node: Node = { type: "Literal", value: "hello" };
      expect(isStringLiteral(node)).toBe(true);
    });

    test("returns false for non-string Literal node", () => {
      const numLiteral: Node = { type: "Literal", value: 123 };
      const boolLiteral: Node = { type: "Literal", value: true };
      const nullValLiteral: Node = { type: "Literal", value: null };
      const undefLiteral: Node = { type: "Literal", value: undefined };
      expect(isStringLiteral(numLiteral)).toBe(false);
      expect(isStringLiteral(boolLiteral)).toBe(false);
      expect(isStringLiteral(nullValLiteral)).toBe(false);
      expect(isStringLiteral(undefLiteral)).toBe(false);
    });

    test("returns false for non-Literal node", () => {
      const node: Node = { type: "Identifier", name: "foo" };
      expect(isStringLiteral(node)).toBe(false);
    });

    test("returns false for null and undefined", () => {
      expect(isStringLiteral(null)).toBe(false);
      expect(isStringLiteral(undefined)).toBe(false);
    });

    test("returns false for non-node objects and primitives", () => {
      const emptyObj: unknown = {};
      const strVal: unknown = "string";
      expect(isStringLiteral(emptyObj as Node)).toBe(false);
      expect(isStringLiteral(strVal as Node)).toBe(false);
    });
  });

  describe("isTemplateLiteral", () => {
    test("returns true for TemplateLiteral node", () => {
      const node: Node = { type: "TemplateLiteral", quasis: [], expressions: [] };
      expect(isTemplateLiteral(node)).toBe(true);
    });

    test("returns false for non-TemplateLiteral node", () => {
      const node: Node = { type: "Identifier", name: "foo" };
      expect(isTemplateLiteral(node)).toBe(false);
    });

    test("returns false for null and undefined", () => {
      expect(isTemplateLiteral(null)).toBe(false);
      expect(isTemplateLiteral(undefined)).toBe(false);
    });

    test("returns false for non-node objects and primitives", () => {
      const emptyObj: unknown = {};
      const numVal: unknown = 100;
      expect(isTemplateLiteral(emptyObj as Node)).toBe(false);
      expect(isTemplateLiteral(numVal as Node)).toBe(false);
    });
  });

  describe("getRootCallee", () => {
    test("returns null when node is null or undefined", () => {
      expect(getRootCallee(null)).toBeNull();
      expect(getRootCallee(undefined)).toBeNull();
    });

    test("returns the node itself if it is not a MemberExpression or CallExpression", () => {
      const idNode = { type: "Identifier", name: "foo" } as unknown as ESTree.Node;
      expect(getRootCallee(idNode)).toBe(idNode);
    });

    test("extracts root callee from a MemberExpression", () => {
      const idNode = { type: "Identifier", name: "describe" } as unknown as ESTree.Node;
      const memberNode = {
        type: "MemberExpression",
        object: idNode,
        property: { type: "Identifier", name: "skip" },
      } as unknown as ESTree.Node;
      expect(getRootCallee(memberNode)).toBe(idNode);
    });

    test("extracts root callee from a CallExpression", () => {
      const idNode = { type: "Identifier", name: "describe" } as unknown as ESTree.Node;
      const callNode = {
        type: "CallExpression",
        callee: idNode,
        arguments: [],
      } as unknown as ESTree.Node;
      expect(getRootCallee(callNode)).toBe(idNode);
    });

    test("extracts root callee from nested MemberExpression and CallExpression chains", () => {
      const idNode = { type: "Identifier", name: "describe" } as unknown as ESTree.Node;
      const member1 = {
        type: "MemberExpression",
        object: idNode,
        property: { type: "Identifier", name: "each" },
      } as unknown as ESTree.Node;
      const call1 = {
        type: "CallExpression",
        callee: member1,
        arguments: [],
      } as unknown as ESTree.Node;
      const member2 = {
        type: "MemberExpression",
        object: call1,
        property: { type: "Identifier", name: "skip" },
      } as unknown as ESTree.Node;
      expect(getRootCallee(member2)).toBe(idNode);
    });
  });

  describe("isDescribeCall", () => {
    test("returns true for direct describe call", () => {
      const callNode = {
        type: "CallExpression",
        callee: { type: "Identifier", name: "describe" },
        arguments: [],
      } as unknown as ESTree.CallExpression;
      expect(isDescribeCall(callNode)).toBe(true);
    });

    test("returns true for chained describe calls", () => {
      const callee = {
        type: "MemberExpression",
        object: { type: "Identifier", name: "describe" },
        property: { type: "Identifier", name: "skip" },
      } as unknown as ESTree.Node;
      const callNode = {
        type: "CallExpression",
        callee,
        arguments: [],
      } as unknown as ESTree.CallExpression;
      expect(isDescribeCall(callNode)).toBe(true);
    });

    test("returns false for non-describe function calls", () => {
      const callNode = {
        type: "CallExpression",
        callee: { type: "Identifier", name: "test" },
        arguments: [],
      } as unknown as ESTree.CallExpression;
      expect(isDescribeCall(callNode)).toBe(false);
    });

    test("returns false when root callee is not an Identifier", () => {
      const callNode = {
        type: "CallExpression",
        callee: { type: "FunctionExpression" },
        arguments: [],
      } as unknown as ESTree.CallExpression;
      expect(isDescribeCall(callNode)).toBe(false);
    });
  });

  describe("isTestCall", () => {
    test("returns true for direct test call", () => {
      const callNode = {
        type: "CallExpression",
        callee: { type: "Identifier", name: "test" },
        arguments: [],
      } as unknown as ESTree.CallExpression;
      expect(isTestCall(callNode)).toBe(true);
    });

    test("returns true for direct it call", () => {
      const callNode = {
        type: "CallExpression",
        callee: { type: "Identifier", name: "it" },
        arguments: [],
      } as unknown as ESTree.CallExpression;
      expect(isTestCall(callNode)).toBe(true);
    });

    test("returns true for chained test calls", () => {
      const callee = {
        type: "MemberExpression",
        object: { type: "Identifier", name: "test" },
        property: { type: "Identifier", name: "only" },
      } as unknown as ESTree.Node;
      const callNode = {
        type: "CallExpression",
        callee,
        arguments: [],
      } as unknown as ESTree.CallExpression;
      expect(isTestCall(callNode)).toBe(true);
    });

    test("returns true for chained it calls", () => {
      const callee = {
        type: "MemberExpression",
        object: { type: "Identifier", name: "it" },
        property: { type: "Identifier", name: "skip" },
      } as unknown as ESTree.Node;
      const callNode = {
        type: "CallExpression",
        callee,
        arguments: [],
      } as unknown as ESTree.CallExpression;
      expect(isTestCall(callNode)).toBe(true);
    });

    test("returns false for describe calls", () => {
      const callNode = {
        type: "CallExpression",
        callee: { type: "Identifier", name: "describe" },
        arguments: [],
      } as unknown as ESTree.CallExpression;
      expect(isTestCall(callNode)).toBe(false);
    });

    test("returns false for arbitrary function calls", () => {
      const callNode = {
        type: "CallExpression",
        callee: { type: "Identifier", name: "customRunner" },
        arguments: [],
      } as unknown as ESTree.CallExpression;
      expect(isTestCall(callNode)).toBe(false);
    });

    test("returns false when root callee is not an Identifier", () => {
      const callNode = {
        type: "CallExpression",
        callee: { type: "ArrowFunctionExpression" },
        arguments: [],
      } as unknown as ESTree.CallExpression;
      expect(isTestCall(callNode)).toBe(false);
    });
  });

  describe("getStringValue", () => {
    test("returns null for null or undefined node", () => {
      expect(getStringValue(null)).toBeNull();
      expect(getStringValue(undefined)).toBeNull();
    });

    test("returns string value for string Literal", () => {
      const node = { type: "Literal", value: "my-test" } as unknown as ESTree.Node;
      expect(getStringValue(node)).toBe("my-test");
    });

    test("returns null for non-string Literal", () => {
      const node = { type: "Literal", value: 123 } as unknown as ESTree.Node;
      expect(getStringValue(node)).toBeNull();
    });

    test("returns cooked string value for simple TemplateLiteral", () => {
      const node = {
        type: "TemplateLiteral",
        expressions: [],
        quasis: [
          {
            type: "TemplateElement",
            value: { cooked: "suite name", raw: "suite name" },
          },
        ],
      } as unknown as ESTree.Node;
      expect(getStringValue(node)).toBe("suite name");
    });

    test("returns raw string value when cooked is not a string", () => {
      const node = {
        type: "TemplateLiteral",
        expressions: [],
        quasis: [
          {
            type: "TemplateElement",
            value: { cooked: null, raw: "raw suite name" },
          },
        ],
      } as unknown as ESTree.Node;
      expect(getStringValue(node)).toBe("raw suite name");
    });

    test("returns null when neither cooked nor raw is string in TemplateLiteral value", () => {
      const node = {
        type: "TemplateLiteral",
        expressions: [],
        quasis: [
          {
            type: "TemplateElement",
            value: { cooked: 123, raw: 456 },
          },
        ],
      } as unknown as ESTree.Node;
      expect(getStringValue(node)).toBeNull();
    });

    test("returns null when TemplateElement value is not a record with cooked or raw", () => {
      const node = {
        type: "TemplateLiteral",
        expressions: [],
        quasis: [
          {
            type: "TemplateElement",
            value: {},
          },
        ],
      } as unknown as ESTree.Node;
      expect(getStringValue(node)).toBeNull();
    });

    test("returns null when TemplateElement has no value property", () => {
      const node = {
        type: "TemplateLiteral",
        expressions: [],
        quasis: [
          {
            type: "TemplateElement",
          },
        ],
      } as unknown as ESTree.Node;
      expect(getStringValue(node)).toBeNull();
    });

    test("returns null for TemplateLiteral with expressions", () => {
      const node = {
        type: "TemplateLiteral",
        expressions: [{ type: "Identifier", name: "id" }],
        quasis: [
          {
            type: "TemplateElement",
            value: { cooked: "name", raw: "name" },
          },
        ],
      } as unknown as ESTree.Node;
      expect(getStringValue(node)).toBeNull();
    });

    test("returns null for TemplateLiteral with quasis length not equal to 1", () => {
      const emptyQuasis = {
        type: "TemplateLiteral",
        expressions: [],
        quasis: [],
      } as unknown as ESTree.Node;
      expect(getStringValue(emptyQuasis)).toBeNull();

      const multipleQuasis = {
        type: "TemplateLiteral",
        expressions: [],
        quasis: [
          {
            type: "TemplateElement",
            value: { cooked: "a", raw: "a" },
          },
          {
            type: "TemplateElement",
            value: { cooked: "b", raw: "b" },
          },
        ],
      } as unknown as ESTree.Node;
      expect(getStringValue(multipleQuasis)).toBeNull();
    });

    test("returns null for non-Literal and non-TemplateLiteral nodes", () => {
      const idNode = { type: "Identifier", name: "foo" } as unknown as ESTree.Node;
      expect(getStringValue(idNode)).toBeNull();
    });
  });
});
