const HEX_RADIX = 16;
const HEX_BYTE_WIDTH = 2;
const MS_PER_SECOND = 1000;

const encoder = new TextEncoder();

/**
 * Signed ticket payload extracted from /sign query parameters.
 */
export type Ticket = {
  readonly videoId: string;
  readonly subject: string;
  readonly exp: number;
  readonly sig: string;
};

/**
 * Optional verification constraints for ticket validation.
 */
export type VerifyTicketOptions = {
  readonly nowSeconds?: number | undefined;
  readonly maxAgeSeconds?: number | undefined;
};

/**
 * Builds the canonical UTF-8 message signed by HMAC-SHA256.
 */
export function buildTicketMessage(ticket: Pick<Ticket, "videoId" | "subject" | "exp">): string {
  return `${ticket.videoId}.${ticket.subject}.${ticket.exp}`;
}

/**
 * Computes a lowercase hex HMAC-SHA256 digest using Web Crypto.
 */
export async function hmacSha256Hex(secret: string, message: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signature = await crypto.subtle.sign("HMAC", key, encoder.encode(message));
  return Array.from(new Uint8Array(signature), (byte) =>
    byte.toString(HEX_RADIX).padStart(HEX_BYTE_WIDTH, "0"),
  ).join("");
}

/**
 * Compares two hex strings in constant time, case-insensitively.
 */
export function timingSafeEqualHex(left: string, right: string): boolean {
  const leftView = new DataView(encoder.encode(left.toLowerCase()).buffer);
  const rightView = new DataView(encoder.encode(right.toLowerCase()).buffer);
  if (leftView.byteLength !== rightView.byteLength) {
    return false;
  }
  let diff = 0;
  for (let i = 0; i < leftView.byteLength; i += 1) {
    diff |= leftView.getUint8(i) ^ rightView.getUint8(i);
  }
  return diff === 0;
}

/**
 * Checks whether a ticket expiration timestamp is in the future and within maxAgeSeconds.
 */
export function isTicketFresh(exp: number, nowSeconds: number, maxAgeSeconds?: number): boolean {
  if (!Number.isInteger(exp) || exp <= nowSeconds) {
    return false;
  }
  return maxAgeSeconds === undefined || exp - nowSeconds <= maxAgeSeconds;
}

/**
 * Checks whether the ticket signature matches any of the configured secrets.
 */
export async function matchesAnySecret(
  message: string,
  sig: string,
  secrets: readonly string[],
): Promise<boolean> {
  const candidates = await Promise.all(
    secrets.map(async (secret) => hmacSha256Hex(secret, message)),
  );
  return candidates.some((expected) => timingSafeEqualHex(expected, sig));
}

/**
 * Verifies a signed ticket's freshness and HMAC-SHA256 signature against active secrets.
 */
export async function verifyTicket(
  ticket: Ticket,
  secrets: readonly string[],
  options: VerifyTicketOptions = {},
): Promise<boolean> {
  const nowSeconds = options.nowSeconds ?? Math.floor(Date.now() / MS_PER_SECOND);
  if (!isTicketFresh(ticket.exp, nowSeconds, options.maxAgeSeconds)) {
    return false;
  }
  const message = buildTicketMessage(ticket);
  return matchesAnySecret(message, ticket.sig, secrets);
}
