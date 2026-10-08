import assert from "node:assert/strict";

import {
  isCallExpression,
  isIdentifier,
  isMemberExpression,
  isStringLiteral,
} from "../../src/utils/ast-guards.js";
import { getSourceFilePath } from "../../src/utils/get-source-file-path.js";
import { getTestFilePath } from "../../src/utils/get-test-file-path.js";

import type { Node } from "../../src/utils/ast-guards.js";

function describe(_suiteName: string, testSuite: () => void): void {
  testSuite();
}

function it(_testName: string, testCase: () => void): void {
  testCase();
}

const dummyIdentifier: Node = {
  type: "Identifier",
  name: "foo",
  start: 0,
  end: 3,
};

const dummyLiteralString: Node = {
  type: "Literal",
  value: "hello",
  raw: '"hello"',
  start: 0,
  end: 7,
};

const dummyLiteralNumber: Node = {
  type: "Literal",
  value: 123,
  raw: "123",
  start: 0,
  end: 3,
};

const dummyMemberExpr: Node = {
  type: "MemberExpression",
  object: dummyIdentifier,
  property: dummyIdentifier,
  computed: false,
  optional: false,
  start: 0,
  end: 7,
};

const dummyCallExpr: Node = {
  type: "CallExpression",
  callee: dummyIdentifier,
  arguments: [],
  optional: false,
  start: 0,
  end: 5,
};

describe("getTestFilePath", () => {
  it("resolves test file path for mapped workspace root", () => {
    const sourcePath = "/app/api/actions/verify.ts";
    const expectedTestPath = "/app/tests/api/actions/verify.test.ts";
    assert.equal(getTestFilePath(sourcePath), expectedTestPath);
  });

  it("falls back to co-located test path for unmapped root", () => {
    const unmappedSource = "/app/other/helper.ts";
    const expectedUnmappedTest = "/app/other/helper.test.ts";
    assert.equal(getTestFilePath(unmappedSource), expectedUnmappedTest);
  });
});

describe("getSourceFilePath", () => {
  it("resolves source file path from test file path", () => {
    const sourcePath = "/app/api/actions/verify.ts";
    const expectedTestPath = "/app/tests/api/actions/verify.test.ts";
    assert.equal(getSourceFilePath(expectedTestPath), sourcePath);
  });

  it("handles .spec suffix and different extensions", () => {
    const specTestPath = "/app/tests/web/components/Button.spec.tsx";
    const expectedSpecSourcePath = "/app/web/components/Button.tsx";
    assert.equal(getSourceFilePath(specTestPath), expectedSpecSourcePath);
  });

  it("falls back to co-located source path for unmapped root", () => {
    const unmappedSource = "/app/other/helper.ts";
    const expectedUnmappedTest = "/app/other/helper.test.ts";
    assert.equal(getSourceFilePath(expectedUnmappedTest), unmappedSource);
  });
});

describe("ast-guards", () => {
  describe("isIdentifier", () => {
    it("returns true for Identifier nodes and false otherwise", () => {
      assert.equal(isIdentifier(dummyIdentifier), true);
      assert.equal(isIdentifier(dummyLiteralString), false);
      assert.equal(isIdentifier(null), false);
      assert.equal(isIdentifier(undefined), false);
    });
  });

  describe("isMemberExpression", () => {
    it("returns true for MemberExpression nodes and false otherwise", () => {
      assert.equal(isMemberExpression(dummyMemberExpr), true);
      assert.equal(isMemberExpression(dummyCallExpr), false);
      assert.equal(isMemberExpression(null), false);
    });
  });

  describe("isCallExpression", () => {
    it("returns true for CallExpression nodes and false otherwise", () => {
      assert.equal(isCallExpression(dummyCallExpr), true);
      assert.equal(isCallExpression(dummyIdentifier), false);
      assert.equal(isCallExpression(null), false);
    });
  });

  describe("isStringLiteral", () => {
    it("returns true for string Literal nodes and false otherwise", () => {
      assert.equal(isStringLiteral(dummyLiteralString), true);
      assert.equal(isStringLiteral(dummyLiteralNumber), false);
      assert.equal(isStringLiteral(dummyIdentifier), false);
      assert.equal(isStringLiteral(null), false);
    });
  });
});
