import { createHmac, generateKeyPairSync } from "node:crypto";
import { beforeAll, describe, expect, test, vi } from "vitest";
import { ZodError } from "zod";

import { HTTP_FORBIDDEN } from "@/constants.js";
import worker, {
  createCorsHeaders,
  createJsonResponse,
  extractErrorMessage,
  extractTicket,
  fetch,
  handleOptions,
  handleRoute,
  handleSign,
  handleSignRoute,
  isAuthorizedSignRequest,
  isSignPath,
  parseSignQuery,
  resolveRawVideoId,
} from "@/index.js";

import type { Env, WorkerConfig } from "@/types.js";

describe("index", () => {
  let validEnv: Env;
  let brokenEnv: Env;

  function signTicketSig(params: {
    readonly secret: string;
    readonly videoId: string;
    readonly subject: string;
    readonly exp: number;
  }): string {
    return createHmac("sha256", params.secret)
      .update(`${params.videoId}.${params.subject}.${params.exp}`)
      .digest("hex");
  }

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

  describe("resolveRawVideoId", () => {
    test("returns videoId from query parameter when present", () => {
      const url = new URL("https://example.com/sign?videoId=video123");
      expect(resolveRawVideoId(url)).toBe("video123");
    });

    test("returns videoId from pathname when query parameter is absent", () => {
      const url = new URL("https://example.com/video123");
      expect(resolveRawVideoId(url)).toBe("video123");
    });

    test("returns undefined when path is /sign without query param", () => {
      const url = new URL("https://example.com/sign");
      expect(resolveRawVideoId(url)).toBeUndefined();
    });

    test("returns undefined when path is root /", () => {
      const url = new URL("https://example.com/");
      expect(resolveRawVideoId(url)).toBeUndefined();
    });
  });

  describe("parseVideoIdParameter", () => {
    test("validates valid videoId from query or pathname", () => {
      const queryUrl = new URL("https://example.com/sign?videoId=videoabc");
      expect(parseSignQuery(queryUrl)).toHaveProperty("videoId", "videoabc");

      const pathUrl = new URL("https://example.com/videoabc");
      expect(parseSignQuery(pathUrl)).toHaveProperty("videoId", "videoabc");
    });

    test("returns error when videoId is invalid or missing", () => {
      const invalidUrl = new URL("https://example.com/sign?videoId=bad-id!");
      expect(parseSignQuery(invalidUrl)).toStrictEqual({
        error: "videoId must be an alphanumeric string",
      });

      const missingUrl = new URL("https://example.com/sign");
      expect(parseSignQuery(missingUrl)).toStrictEqual({
        error: "Missing required query parameter: videoId",
      });
    });
  });

  describe("isSignPath", () => {
    test("returns true for /sign", () => {
      expect(isSignPath("/sign")).toBe(true);
    });

    test("returns true for single segment valid alphanumeric videoId path", () => {
      expect(isSignPath("/video123")).toBe(true);
    });

    test("returns false for non-matching single segment paths", () => {
      expect(isSignPath("/favicon.ico")).toBe(false);
      expect(isSignPath("/robots.txt")).toBe(false);
      expect(isSignPath("/bad-id!")).toBe(false);
    });

    test("returns false for root or empty string", () => {
      expect(isSignPath("")).toBe(false);
      expect(isSignPath("/")).toBe(false);
    });

    test("returns false for multi-segment paths", () => {
      expect(isSignPath("/foo/bar")).toBe(false);
    });
  });

  describe("parseSignQuery", () => {
    test("returns videoId when query parameter is valid", () => {
      const url = new URL("https://example.com/sign?videoId=videoabc");
      const result = parseSignQuery(url);
      expect(result).toStrictEqual({ videoId: "videoabc" });
    });

    test("extracts videoId from pathname when query parameter is omitted", () => {
      const url = new URL("https://example.com/videoabc");
      const result = parseSignQuery(url);
      expect(result).toStrictEqual({ videoId: "videoabc" });
    });

    test("trims whitespace from videoId query parameter", () => {
      const url = new URL("https://example.com/sign?videoId=%20%20videoxyz%20%20");
      const result = parseSignQuery(url);
      expect(result).toStrictEqual({ videoId: "videoxyz" });
    });

    test("returns error when videoId is not alphanumeric", () => {
      const url = new URL("https://example.com/sign?videoId=bad-id!");
      const result = parseSignQuery(url);
      expect(result).toStrictEqual({
        error: "videoId must be an alphanumeric string",
      });
    });

    test("returns error when videoId exceeds 128 characters", () => {
      const tooLong = "a".repeat(129);
      const url = new URL(`https://example.com/sign?videoId=${tooLong}`);
      const result = parseSignQuery(url);
      expect(result).toStrictEqual({
        error: "videoId exceeds maximum length of 128 characters",
      });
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

    test("returns optional ticket fields when valid", () => {
      const sig = "a".repeat(64);
      const url = new URL(
        `https://example.com/sign?videoId=videoabc&subject=%20user-1%20&exp=1700003600&sig=${sig}`,
      );
      const result = parseSignQuery(url);
      expect(result).toStrictEqual({
        videoId: "videoabc",
        subject: "user-1",
        exp: 1_700_003_600,
        sig,
      });
    });

    test("returns validation error when sig is not 64 hex characters", () => {
      const url = new URL("https://example.com/sign?videoId=videoabc&sig=short");
      const result = parseSignQuery(url);
      expect(result).toStrictEqual({ error: "sig must be a 64-character hex string" });
    });

    test("returns validation error when exp is not an integer", () => {
      const url = new URL("https://example.com/sign?videoId=videoabc&exp=bad");
      const result = parseSignQuery(url);
      expect(result).toStrictEqual({ error: "exp must be an integer" });
    });

    test("returns validation error when subject exceeds 128 characters", () => {
      const url = new URL(`https://example.com/sign?videoId=videoabc&subject=${"a".repeat(129)}`);
      const result = parseSignQuery(url);
      expect(result).toStrictEqual({
        error: "subject exceeds maximum length of 128 characters",
      });
    });
  });

  describe("extractTicket", () => {
    test("returns undefined when exp or sig is missing", () => {
      expect(extractTicket({ videoId: "video1" })).toBeUndefined();
      expect(extractTicket({ videoId: "video1", exp: 1_700_000_100 })).toBeUndefined();
      expect(extractTicket({ videoId: "video1", sig: "a".repeat(64) })).toBeUndefined();
    });

    test("returns ticket with empty subject fallback when exp and sig are present", () => {
      const sig = "b".repeat(64);
      expect(extractTicket({ videoId: "video1", exp: 1_700_000_100, sig })).toStrictEqual({
        videoId: "video1",
        subject: "",
        exp: 1_700_000_100,
        sig,
      });
      expect(
        extractTicket({ videoId: "video1", subject: "cust-9", exp: 1_700_000_100, sig }),
      ).toStrictEqual({
        videoId: "video1",
        subject: "cust-9",
        exp: 1_700_000_100,
        sig,
      });
    });
  });

  describe("isAuthorizedSignRequest", () => {
    const baseConfig: WorkerConfig = {
      tokenTypes: [{ name: "playback", audience: "v" }],
      expirationSeconds: 7200,
      corsOrigin: "https://example.com",
      ticketSecrets: [],
    };

    test("returns true immediately when ticketSecrets is empty", async () => {
      await expect(isAuthorizedSignRequest({ videoId: "video1" }, baseConfig)).resolves.toBe(true);
    });

    test("returns false when ticketSecrets is configured but ticket is missing", async () => {
      const configWithSecret: WorkerConfig = {
        ...baseConfig,
        ticketSecrets: ["secret-1"],
      };
      await expect(isAuthorizedSignRequest({ videoId: "video1" }, configWithSecret)).resolves.toBe(
        false,
      );
    });

    test("returns true when ticket is valid against configured secret", async () => {
      const nowSeconds = 1_700_000_000;
      vi.useFakeTimers();
      vi.setSystemTime(nowSeconds * 1000);

      const exp = nowSeconds + 600;
      const sig = signTicketSig({
        secret: "secret-1",
        videoId: "video1",
        subject: "user-1",
        exp,
      });
      const configWithSecret: WorkerConfig = {
        ...baseConfig,
        ticketSecrets: ["secret-1"],
        ticketMaxAgeSeconds: 3600,
      };

      await expect(
        isAuthorizedSignRequest(
          { videoId: "video1", subject: "user-1", exp, sig },
          configWithSecret,
        ),
      ).resolves.toBe(true);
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

    test("returns 400 when videoId is not alphanumeric", async () => {
      const request = new Request("https://worker.dev/sign?videoId=video-123", { method: "GET" });
      const response = await handleSign(request, validEnv);
      expect(response.status).toBe(400);

      const data: Record<string, unknown> = await response.json();
      expect(data).toStrictEqual({
        error: "videoId must be an alphanumeric string",
      });
    });

    test("returns 200 with tokens when valid videoId is provided", async () => {
      const request = new Request("https://worker.dev/sign?videoId=video123", { method: "GET" });
      const response = await handleSign(request, validEnv);
      expect(response.status).toBe(200);

      const data: {
        readonly videoId: string;
        readonly tokens: Record<string, string>;
      } = await response.json();
      expect(data.videoId).toBe("video123");
      expect(data.tokens["playback"]).toBeTypeOf("string");
      expect(data.tokens["thumbnail"]).toBeTypeOf("string");
      expect(data.tokens["storyboard"]).toBeTypeOf("string");
    });

    test("returns 200 when TICKET_SECRET is unset and valid videoId is provided", async () => {
      const request = new Request("https://worker.dev/sign?videoId=video123", { method: "GET" });
      const response = await handleSign(request, validEnv);
      expect(response.status).toBe(200);
    });

    test("returns 400 when TICKET_SECRET is unset but ticket parameters are malformed", async () => {
      const request = new Request(
        "https://worker.dev/sign?videoId=video123&exp=not-a-number&sig=invalid",
        { method: "GET" },
      );
      const response = await handleSign(request, validEnv);
      expect(response.status).toBe(400);
      const body: Record<string, unknown> = await response.json();
      expect(body).toStrictEqual({ error: "exp must be an integer" });
    });

    test("returns 400 when TICKET_SECRET is set and ticket parameters are malformed", async () => {
      const ticketEnv: Env = {
        ...validEnv,
        TICKET_SECRET: "shared-secret",
        TICKET_MAX_AGE_SECONDS: "3600",
      };
      const request = new Request("https://worker.dev/sign?videoId=video123&sig=short", {
        method: "GET",
      });
      const response = await handleSign(request, ticketEnv);
      expect(response.status).toBe(400);
      const body: Record<string, unknown> = await response.json();
      expect(body).toStrictEqual({ error: "sig must be a 64-character hex string" });
    });

    test("returns 200 when TICKET_SECRET is set and valid ticket is provided", async () => {
      const nowSeconds = 1_700_000_000;
      vi.useFakeTimers();
      vi.setSystemTime(nowSeconds * 1000);

      const ticketEnv: Env = {
        ...validEnv,
        TICKET_SECRET: "shared-secret",
        TICKET_MAX_AGE_SECONDS: "3600",
      };
      const exp = nowSeconds + 600;
      const sig = signTicketSig({
        secret: "shared-secret",
        videoId: "video123",
        subject: "cust-42",
        exp,
      });
      const request = new Request(
        `https://worker.dev/sign?videoId=video123&subject=cust-42&exp=${exp}&sig=${sig}`,
        { method: "GET" },
      );

      const response = await handleSign(request, ticketEnv);
      expect(response.status).toBe(200);
      expect(response.headers.get("Access-Control-Allow-Origin")).toBe("https://example.com");
    });

    test("returns 403 with generic error and CORS headers when ticket is missing or invalid", async () => {
      const nowSeconds = 1_700_000_000;
      vi.useFakeTimers();
      vi.setSystemTime(nowSeconds * 1000);

      const ticketEnv: Env = {
        ...validEnv,
        TICKET_SECRET: "shared-secret",
        TICKET_MAX_AGE_SECONDS: "3600",
      };

      const validExp = nowSeconds + 600;
      const expiredExp = nowSeconds - 10;
      const farFutureExp = nowSeconds + 7200;

      const invalidUrls = [
        `https://worker.dev/sign?videoId=video123&exp=${validExp}`,
        `https://worker.dev/sign?videoId=video123&sig=${signTicketSig({ secret: "shared-secret", videoId: "video123", subject: "", exp: validExp })}`,
        `https://worker.dev/sign?videoId=video123&exp=${expiredExp}&sig=${signTicketSig({ secret: "shared-secret", videoId: "video123", subject: "", exp: expiredExp })}`,
        `https://worker.dev/sign?videoId=video123&exp=${validExp}&sig=${signTicketSig({ secret: "wrong-secret", videoId: "video123", subject: "", exp: validExp })}`,
        `https://worker.dev/sign?videoId=video123&exp=${farFutureExp}&sig=${signTicketSig({ secret: "shared-secret", videoId: "video123", subject: "", exp: farFutureExp })}`,
      ];

      const responses = await Promise.all(
        invalidUrls.map(async (url) => handleSign(new Request(url, { method: "GET" }), ticketEnv)),
      );
      const bodies: Array<Record<string, unknown>> = await Promise.all(
        responses.map(async (response) => response.json()),
      );

      for (const [index, response] of responses.entries()) {
        expect(response.status).toBe(HTTP_FORBIDDEN);
        expect(response.headers.get("Access-Control-Allow-Origin")).toBe("https://example.com");
        expect(bodies[index]).toStrictEqual({ error: "Invalid or expired ticket" });
      }
    });
  });

  describe("handleSignRoute", () => {
    test("routes GET requests to handleSign", async () => {
      const request = new Request("https://worker.dev/sign?videoId=video123", { method: "GET" });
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
      const request = new Request("https://worker.dev/sign/?videoId=video123", { method: "GET" });
      const response = await handleRoute(request, validEnv);
      expect(response.status).toBe(200);
    });

    test("routes path-based videoId requests correctly", async () => {
      const request = new Request("https://worker.dev/video123", { method: "GET" });
      const response = await handleRoute(request, validEnv);
      expect(response.status).toBe(200);

      const data: { readonly videoId: string } = await response.json();
      expect(data.videoId).toBe("video123");
    });

    test("returns 404 for unrelated single segment paths like favicon.ico and robots.txt", async () => {
      const faviconReq = new Request("https://worker.dev/favicon.ico", { method: "GET" });
      const faviconRes = await handleRoute(faviconReq, validEnv);
      expect(faviconRes.status).toBe(404);
      await expect(faviconRes.json()).resolves.toStrictEqual({ error: "Not Found" });

      const robotsReq = new Request("https://worker.dev/robots.txt", { method: "GET" });
      const robotsRes = await handleRoute(robotsReq, validEnv);
      expect(robotsRes.status).toBe(404);
      await expect(robotsRes.json()).resolves.toStrictEqual({ error: "Not Found" });

      const badIdReq = new Request("https://worker.dev/bad-id!", { method: "GET" });
      const badIdRes = await handleRoute(badIdReq, validEnv);
      expect(badIdRes.status).toBe(404);
      await expect(badIdRes.json()).resolves.toStrictEqual({ error: "Not Found" });
    });

    test("returns 400 for /sign request with invalid videoId format", async () => {
      const request = new Request("https://worker.dev/sign?videoId=bad-id!", { method: "GET" });
      const response = await handleRoute(request, validEnv);
      expect(response.status).toBe(400);

      const data: Record<string, unknown> = await response.json();
      expect(data).toStrictEqual({
        error: "videoId must be an alphanumeric string",
      });
    });

    test("returns 405 Method Not Allowed for non-GET/OPTIONS requests to /sign", async () => {
      const request = new Request("https://worker.dev/sign", { method: "POST" });
      const response = await handleRoute(request, validEnv);
      expect(response.status).toBe(405);
      expect(response.headers.get("Allow")).toBe("GET, OPTIONS");

      const data: Record<string, unknown> = await response.json();
      expect(data).toStrictEqual({ error: "Method Not Allowed" });
    });

    test("returns 404 for multi-segment path endpoints", async () => {
      const request = new Request("https://worker.dev/foo/bar", { method: "GET" });
      const response = await handleRoute(request, validEnv);
      expect(response.status).toBe(404);

      const data: Record<string, unknown> = await response.json();
      expect(data).toStrictEqual({ error: "Not Found" });
    });
  });

  describe("fetch", () => {
    test("delegates request handling and catches unexpected errors returning 500", async () => {
      const request = new Request("https://worker.dev/sign?videoId=video123", { method: "GET" });
      const response = await fetch(request, brokenEnv);
      expect(response.status).toBe(500);

      const data: Record<string, unknown> = await response.json();
      expect(data).toStrictEqual({ error: "Internal Server Error" });
    });

    test("catches parseConfig errors when env is invalid and returns 500 with default CORS headers", async () => {
      const request = new Request("https://worker.dev/sign?videoId=video123", { method: "GET" });
      const response = await fetch(request, {} as unknown as Env);
      expect(response.status).toBe(500);
      expect(response.headers.get("Access-Control-Allow-Origin")).toBe("*");

      const data: Record<string, unknown> = await response.json();
      expect(data).toStrictEqual({ error: "Internal Server Error" });
    });

    test("handles valid requests via fetch handler", async () => {
      const request = new Request("https://worker.dev/sign?videoId=videoabc", { method: "GET" });
      const response = await fetch(request, validEnv);
      expect(response.status).toBe(200);
      expect(worker).toHaveProperty("fetch");
    });
  });
});
