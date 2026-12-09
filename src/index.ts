import console from "node:console";

import { parseConfig } from "@/config.js";
import {
  HTTP_BAD_REQUEST,
  HTTP_FORBIDDEN,
  HTTP_INTERNAL_ERROR,
  HTTP_METHOD_NOT_ALLOWED,
  HTTP_NOT_FOUND,
  HTTP_OK,
} from "@/constants.js";
import { signTokens } from "@/signer.js";
import { verifyTicket } from "@/ticket.js";
import { isValidVideoIdFormat, SignQuerySchema } from "@/types.js";

import type { ZodError } from "zod";
import type { Ticket } from "@/ticket.js";
import type { Env, SignQuery, WorkerConfig } from "@/types.js";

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
 * Resolves raw video ID from query parameter or pathname.
 */
export function resolveRawVideoId(url: URL): string | undefined {
  const queryVideoId = url.searchParams.get("videoId");
  if (queryVideoId) {
    return queryVideoId;
  }
  const normalizedPath = url.pathname.replace(/\/+$/, "");
  if (normalizedPath !== "/sign" && normalizedPath.length > 1) {
    return normalizedPath.slice(1);
  }
  return undefined;
}

/**
 * Validates videoId parameter extracted from URL.
 */
function parseVideoIdParameter(url: URL): string | { readonly error: string } {
  const rawVideoId = resolveRawVideoId(url);
  const videoIdResult = SignQuerySchema.shape.videoId.safeParse(rawVideoId);
  if (!videoIdResult.success) {
    const error = extractErrorMessage(
      videoIdResult.error,
      "Missing required query parameter: videoId",
    );
    return { error };
  }
  return videoIdResult.data;
}

/**
 * Parses and validates query parameters for the /sign route or path videoId.
 */
export function parseSignQuery(url: URL): SignQuery | { readonly error: string } {
  const videoIdOrError = parseVideoIdParameter(url);
  if (typeof videoIdOrError !== "string") {
    return videoIdOrError;
  }
  const params = Object.fromEntries(url.searchParams);
  const query = SignQuerySchema.safeParse({ ...params, videoId: videoIdOrError });
  if (!query.success) {
    return { error: extractErrorMessage(query.error, "Invalid query parameters") };
  }
  return query.data;
}

/**
 * Builds a Ticket from validated query parameters when exp and sig are present.
 */
export function extractTicket(query: SignQuery): Ticket | undefined {
  if (query.exp === undefined || query.sig === undefined) {
    return undefined;
  }
  return {
    videoId: query.videoId,
    subject: query.subject ?? "",
    exp: query.exp,
    sig: query.sig,
  };
}

/**
 * Verifies ticket authorization for a /sign request when ticket enforcement is enabled.
 */
export async function isAuthorizedSignRequest(
  query: SignQuery,
  config: WorkerConfig,
): Promise<boolean> {
  if (config.ticketSecrets.length === 0) {
    return true;
  }
  const ticket = extractTicket(query);
  if (!ticket) {
    return false;
  }
  return verifyTicket(ticket, config.ticketSecrets, {
    maxAgeSeconds: config.ticketMaxAgeSeconds,
  });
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

  if (!(await isAuthorizedSignRequest(parsed, config))) {
    return createJsonResponse(
      { error: "Invalid or expired ticket" },
      HTTP_FORBIDDEN,
      config.corsOrigin,
    );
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
 * Determines whether normalized path matches /sign or a single segment videoId path.
 */
export function isSignPath(normalizedPath: string): boolean {
  if (normalizedPath === "/sign") {
    return true;
  }
  if (normalizedPath.length <= 1 || normalizedPath.slice(1).includes("/")) {
    return false;
  }
  const segment = normalizedPath.slice(1);
  return isValidVideoIdFormat(segment);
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
  if (isSignPath(normalizedPath)) {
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
