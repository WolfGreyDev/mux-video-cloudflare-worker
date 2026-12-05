import { describe, expect, test } from "vitest";

import {
  HTTP_BAD_REQUEST,
  HTTP_FORBIDDEN,
  HTTP_INTERNAL_ERROR,
  HTTP_METHOD_NOT_ALLOWED,
  HTTP_NOT_FOUND,
  HTTP_OK,
} from "@/constants.js";

describe("constants", () => {
  describe("HTTP_OK", () => {
    test("has value 200", () => {
      expect(HTTP_OK).toBe(200);
    });
  });

  describe("HTTP_BAD_REQUEST", () => {
    test("has value 400", () => {
      expect(HTTP_BAD_REQUEST).toBe(400);
    });
  });

  describe("HTTP_FORBIDDEN", () => {
    test("has value 403", () => {
      expect(HTTP_FORBIDDEN).toBe(403);
    });
  });

  describe("HTTP_NOT_FOUND", () => {
    test("has value 404", () => {
      expect(HTTP_NOT_FOUND).toBe(404);
    });
  });

  describe("HTTP_METHOD_NOT_ALLOWED", () => {
    test("has value 405", () => {
      expect(HTTP_METHOD_NOT_ALLOWED).toBe(405);
    });
  });

  describe("HTTP_INTERNAL_ERROR", () => {
    test("has value 500", () => {
      expect(HTTP_INTERNAL_ERROR).toBe(500);
    });
  });
});
