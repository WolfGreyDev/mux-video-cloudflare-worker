import console from "node:console";

import { parseConfig } from "@/config.js";
import { signTokens } from "@/signer.js";
import { SignQuerySchema } from "@/types.js";

import type { ZodError } from "zod";
import type { Env, WorkerConfig } from "@/types.js";

export const HTTP_OK = 200;
export const HTTP_BAD_REQUEST = 400;
export const HTTP_NOT_FOUND = 404;
export const HTTP_METHOD_NOT_ALLOWED = 405;
export const HTTP_INTERNAL_ERROR = 500;

/**
 * Creates standard CORS response headers with the given origin.
 */
export function createCorsHeaders(origin: string): Record<string, string> {
  return {
    "Access-Control-Allow-Origin": origin,
    "Access-Control-Allow-Methods": "GET, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    "Access-Control-Max-Age": "86400",
  };
}

/**
 * Constructs a standardized JSON response with status and CORS headers.
 */
export function createJsonResponse(
  data: Record<string, unknown>,
  status: number,
  origin: string,
): Response {
  return Response.json(data, {
    status,
    headers: createCorsHeaders(origin),
  });
}

/**
 * Handles CORS OPTIONS preflight requests.
 */
export function handleOptions(origin: string): Response {
  return new Response(null, {
    status: HTTP_OK,
    headers: createCorsHeaders(origin),
  });
}

/**
 * Extracts error message from Zod validation error or returns fallback.
 */
export function extractErrorMessage(error: ZodError, fallback: string): string {
  const issue = error.issues[0];
  return issue ? issue.message : fallback;
}

/**
 * Parses and validates query parameters for the /sign route.
 */
export function parseSignQuery(
  url: URL,
): { readonly videoId: string } | { readonly error: string } {
  const query = SignQuerySchema.safeParse(Object.fromEntries(url.searchParams));
  if (!query.success) {
    const error = extractErrorMessage(query.error, "Missing required query parameter: videoId");
    return { error };
  }
  return { videoId: query.data.videoId };
}

/**
 * Validates request parameters and signs playback tokens for videoId.
 */
export async function handleSign(
  request: Request,
  env: Env,
  existingConfig?: WorkerConfig,
): Promise<Response> {
  const config = existingConfig ?? parseConfig(env);
  const parsed = parseSignQuery(new URL(request.url));

  if ("error" in parsed) {
    return createJsonResponse({ error: parsed.error }, HTTP_BAD_REQUEST, config.corsOrigin);
  }

  const tokens = await signTokens(parsed.videoId, config, env);
  return createJsonResponse({ videoId: parsed.videoId, tokens }, HTTP_OK, config.corsOrigin);
}

/**
 * Handles incoming requests to the /sign route.
 */
export async function handleSignRoute(
  request: Request,
  env: Env,
  existingConfig?: WorkerConfig,
): Promise<Response> {
  const config = existingConfig ?? parseConfig(env);
  if (request.method === "GET") {
    return handleSign(request, env, config);
  }

  return Response.json(
    { error: "Method Not Allowed" },
    {
      status: HTTP_METHOD_NOT_ALLOWED,
      headers: {
        Allow: "GET, OPTIONS",
        ...createCorsHeaders(config.corsOrigin),
      },
    },
  );
}

/**
 * Routes HTTP requests to corresponding route handlers.
 */
export async function handleRoute(
  request: Request,
  env: Env,
  existingConfig?: WorkerConfig,
): Promise<Response> {
  const config = existingConfig ?? parseConfig(env);
  if (request.method === "OPTIONS") {
    return handleOptions(config.corsOrigin);
  }

  const url = new URL(request.url);
  const normalizedPath = url.pathname.replace(/\/+$/, "");
  if (normalizedPath === "/sign") {
    return handleSignRoute(request, env, config);
  }

  return createJsonResponse({ error: "Not Found" }, HTTP_NOT_FOUND, config.corsOrigin);
}

/**
 * Primary Worker fetch handler with top-level error boundary.
 */
export async function fetch(request: Request, env: Env): Promise<Response> {
  let corsOrigin = "*";
  try {
    const config = parseConfig(env);
    corsOrigin = config.corsOrigin;
    return await handleRoute(request, env, config);
  } catch (error) {
    console.error("Worker error during request handling:", error);
    return createJsonResponse({ error: "Internal Server Error" }, HTTP_INTERNAL_ERROR, corsOrigin);
  }
}

const worker = {
  fetch,
};

export default worker;
