import { generateKeyPairSync } from "node:crypto";
import { beforeAll, describe, expect, test } from "vitest";
import { ZodError } from "zod";

import worker, {
  createCorsHeaders,
  createJsonResponse,
  extractErrorMessage,
  fetch,
  handleOptions,
  handleRoute,
  handleSign,
  handleSignRoute,
  parseSignQuery,
} from "@/index.js";

import type { Env } from "@/types.js";

describe("index", () => {
  let validEnv: Env;
  let brokenEnv: Env;

  beforeAll(() => {
    const { privateKey } = generateKeyPairSync("rsa", {
      modulusLength: 2048,
      publicKeyEncoding: { type: "spki", format: "pem" },
      privateKeyEncoding: { type: "pkcs8", format: "pem" },
    });

    validEnv = {
      MUX_SIGNING_KEY_ID: "key-valid-123",
      MUX_PRIVATE_KEY: privateKey,
      CORS_ALLOW_ORIGIN: "https://example.com",
    };

    brokenEnv = {
      MUX_SIGNING_KEY_ID: "key-valid-123",
      MUX_PRIVATE_KEY: "invalid-private-key",
      CORS_ALLOW_ORIGIN: "https://example.com",
    };
  });

  describe("createCorsHeaders", () => {
    test("returns standard CORS headers matching provided origin", () => {
      const headers = createCorsHeaders("https://test.com");
      expect(headers).toStrictEqual({
        "Access-Control-Allow-Origin": "https://test.com",
        "Access-Control-Allow-Methods": "GET, OPTIONS",
        "Access-Control-Allow-Headers": "Content-Type",
        "Access-Control-Max-Age": "86400",
      });
    });
  });

  describe("createJsonResponse", () => {
    test("constructs Response with JSON body, status, and CORS headers", async () => {
      const response = createJsonResponse({ key: "val" }, 201, "https://store.se");
      expect(response.status).toBe(201);
      expect(response.headers.get("Content-Type")).toBe("application/json");
      expect(response.headers.get("Access-Control-Allow-Origin")).toBe("https://store.se");

      const body: Record<string, unknown> = await response.json();
      expect(body).toStrictEqual({ key: "val" });
    });
  });

  describe("handleOptions", () => {
    test("returns 200 Response with CORS headers", () => {
      const response = handleOptions("https://options.test");
      expect(response.status).toBe(200);
      expect(response.headers.get("Access-Control-Allow-Origin")).toBe("https://options.test");
      expect(response.headers.get("Access-Control-Max-Age")).toBe("86400");
    });
  });

  describe("extractErrorMessage", () => {
    test("returns message from first issue when issues are present", () => {
      const error = new ZodError([
        {
          code: "custom",
          path: ["videoId"],
          message: "Custom error message",
        },
      ]);
      expect(extractErrorMessage(error, "Fallback message")).toBe("Custom error message");
    });

    test("returns fallback string when error has no issues", () => {
      const error = new ZodError([]);
      expect(extractErrorMessage(error, "Fallback message")).toBe("Fallback message");
    });
  });

  describe("parseSignQuery", () => {
    test("returns videoId when query parameter is valid", () => {
      const url = new URL("https://example.com/sign?videoId=video-abc");
      const result = parseSignQuery(url);
      expect(result).toStrictEqual({ videoId: "video-abc" });
    });

    test("trims whitespace from videoId query parameter", () => {
      const url = new URL("https://example.com/sign?videoId=%20%20video-xyz%20%20");
      const result = parseSignQuery(url);
      expect(result).toStrictEqual({ videoId: "video-xyz" });
    });

    test("returns error when videoId is missing", () => {
      const url = new URL("https://example.com/sign");
      const result = parseSignQuery(url);
      expect(result).toStrictEqual({
        error: "Missing required query parameter: videoId",
      });
    });

    test("returns error when videoId is empty or whitespace only", () => {
      const url = new URL("https://example.com/sign?videoId=%20%20");
      const result = parseSignQuery(url);
      expect(result).toStrictEqual({
        error: "Missing required query parameter: videoId",
      });
    });
  });

  describe("handleSign", () => {
    test("returns 400 when videoId query param is missing", async () => {
      const request = new Request("https://worker.dev/sign", { method: "GET" });
      const response = await handleSign(request, validEnv);
      expect(response.status).toBe(400);

      const data: Record<string, unknown> = await response.json();
      expect(data).toStrictEqual({
        error: "Missing required query parameter: videoId",
      });
    });

    test("returns 400 when videoId is only whitespace", async () => {
      const request = new Request("https://worker.dev/sign?videoId=%20%20", { method: "GET" });
      const response = await handleSign(request, validEnv);
      expect(response.status).toBe(400);

      const data: Record<string, unknown> = await response.json();
      expect(data).toStrictEqual({
        error: "Missing required query parameter: videoId",
      });
    });

    test("returns 200 with tokens when valid videoId is provided", async () => {
      const request = new Request("https://worker.dev/sign?videoId=video-123", { method: "GET" });
      const response = await handleSign(request, validEnv);
      expect(response.status).toBe(200);

      const data: {
        readonly videoId: string;
        readonly tokens: Record<string, string>;
      } = await response.json();
      expect(data.videoId).toBe("video-123");
      expect(data.tokens["playback"]).toBeTypeOf("string");
      expect(data.tokens["thumbnail"]).toBeTypeOf("string");
      expect(data.tokens["storyboard"]).toBeTypeOf("string");
    });
  });

  describe("handleSignRoute", () => {
    test("routes GET requests to handleSign", async () => {
      const request = new Request("https://worker.dev/sign?videoId=video-123", { method: "GET" });
      const response = await handleSignRoute(request, validEnv);
      expect(response.status).toBe(200);
    });

    test("returns 405 Method Not Allowed for non-GET requests", async () => {
      const request = new Request("https://worker.dev/sign", { method: "DELETE" });
      const response = await handleSignRoute(request, validEnv);
      expect(response.status).toBe(405);
      expect(response.headers.get("Allow")).toBe("GET, OPTIONS");

      const data: Record<string, unknown> = await response.json();
      expect(data).toStrictEqual({ error: "Method Not Allowed" });
    });
  });

  describe("handleRoute", () => {
    test("routes OPTIONS requests to handleOptions", async () => {
      const request = new Request("https://worker.dev/sign", { method: "OPTIONS" });
      const response = await handleRoute(request, validEnv);
      expect(response.status).toBe(200);
      expect(response.headers.get("Access-Control-Allow-Origin")).toBe("https://example.com");
    });

    test("routes requests with trailing slash /sign/ correctly", async () => {
      const request = new Request("https://worker.dev/sign/?videoId=video-123", { method: "GET" });
      const response = await handleRoute(request, validEnv);
      expect(response.status).toBe(200);
    });

    test("returns 405 Method Not Allowed for non-GET/OPTIONS requests to /sign", async () => {
      const request = new Request("https://worker.dev/sign", { method: "POST" });
      const response = await handleRoute(request, validEnv);
      expect(response.status).toBe(405);
      expect(response.headers.get("Allow")).toBe("GET, OPTIONS");

      const data: Record<string, unknown> = await response.json();
      expect(data).toStrictEqual({ error: "Method Not Allowed" });
    });

    test("returns 404 for unknown endpoints", async () => {
      const request = new Request("https://worker.dev/unknown", { method: "GET" });
      const response = await handleRoute(request, validEnv);
      expect(response.status).toBe(404);

      const data: Record<string, unknown> = await response.json();
      expect(data).toStrictEqual({ error: "Not Found" });
    });
  });

  describe("fetch", () => {
    test("delegates request handling and catches unexpected errors returning 500", async () => {
      const request = new Request("https://worker.dev/sign?videoId=video-123", { method: "GET" });
      const response = await fetch(request, brokenEnv);
      expect(response.status).toBe(500);

      const data: Record<string, unknown> = await response.json();
      expect(data).toStrictEqual({ error: "Internal Server Error" });
    });

    test("catches parseConfig errors when env is invalid and returns 500 with default CORS headers", async () => {
      const request = new Request("https://worker.dev/sign?videoId=video-123", { method: "GET" });
      const response = await fetch(request, {} as unknown as Env);
      expect(response.status).toBe(500);
      expect(response.headers.get("Access-Control-Allow-Origin")).toBe("*");

      const data: Record<string, unknown> = await response.json();
      expect(data).toStrictEqual({ error: "Internal Server Error" });
    });

    test("handles valid requests via fetch handler", async () => {
      const request = new Request("https://worker.dev/sign?videoId=video-abc", { method: "GET" });
      const response = await fetch(request, validEnv);
      expect(response.status).toBe(200);
      expect(worker).toHaveProperty("fetch");
    });
  });
});
