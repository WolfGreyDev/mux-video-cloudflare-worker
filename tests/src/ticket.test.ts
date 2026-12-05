import { createHmac } from "node:crypto";
import { describe, expect, test, vi } from "vitest";

import {
  buildTicketMessage,
  hmacSha256Hex,
  isTicketFresh,
  matchesAnySecret,
  timingSafeEqualHex,
  verifyTicket,
} from "@/ticket.js";

import type { Ticket } from "@/ticket.js";

describe("ticket", () => {
  describe("buildTicketMessage", () => {
    test("formats message with subject when subject is present", () => {
      const message = buildTicketMessage({
        videoId: "playback-123",
        subject: "user-42",
        exp: 1_700_000_000,
      });
      expect(message).toBe("playback-123.user-42.1700000000");
    });

    test("formats message with empty segment when subject is empty", () => {
      const message = buildTicketMessage({
        videoId: "playback-123",
        subject: "",
        exp: 1_700_000_000,
      });
      expect(message).toBe("playback-123..1700000000");
    });
  });

  describe("hmacSha256Hex", () => {
    test("computes HMAC-SHA256 lowercase hex matching node crypto vector", async () => {
      const secret = "test-shared-secret";
      const message = "video-abc.customer-1.1700003600";
      const expected = createHmac("sha256", secret).update(message).digest("hex");

      const actual = await hmacSha256Hex(secret, message);
      expect(actual).toBe(expected);
      expect(actual).toHaveLength(64);
    });
  });

  describe("timingSafeEqualHex", () => {
    test("returns true for identical hex strings", () => {
      expect(timingSafeEqualHex("abcdef012345", "abcdef012345")).toBe(true);
    });

    test("returns true for hex strings differing only in letter case", () => {
      expect(timingSafeEqualHex("abcdef012345", "ABCDEF012345")).toBe(true);
    });

    test("returns false for different same-length strings", () => {
      expect(timingSafeEqualHex("abcdef012345", "abcdef012346")).toBe(false);
    });

    test("returns false for strings with different lengths", () => {
      expect(timingSafeEqualHex("abcdef", "abcdef00")).toBe(false);
    });
  });

  describe("isTicketFresh", () => {
    const nowSeconds = 1_700_000_000;

    test("returns true when exp is in the future and maxAgeSeconds is unset", () => {
      expect(isTicketFresh(nowSeconds + 60, nowSeconds)).toBe(true);
    });

    test("returns false when exp is in the past", () => {
      expect(isTicketFresh(nowSeconds - 1, nowSeconds)).toBe(false);
    });

    test("returns false when exp is exactly now", () => {
      expect(isTicketFresh(nowSeconds, nowSeconds)).toBe(false);
    });

    test("returns false when exp is not an integer", () => {
      expect(isTicketFresh(nowSeconds + 10.5, nowSeconds)).toBe(false);
      expect(isTicketFresh(Number.NaN, nowSeconds)).toBe(false);
    });

    test("returns true when exp is within or equal to maxAgeSeconds", () => {
      expect(isTicketFresh(nowSeconds + 300, nowSeconds, 300)).toBe(true);
      expect(isTicketFresh(nowSeconds + 120, nowSeconds, 300)).toBe(true);
    });

    test("returns false when exp exceeds maxAgeSeconds", () => {
      expect(isTicketFresh(nowSeconds + 301, nowSeconds, 300)).toBe(false);
    });
  });

  describe("matchesAnySecret", () => {
    test("returns true when signature matches one of the secrets", async () => {
      const message = "vid.sub.1700003600";
      const sig = createHmac("sha256", "old-secret").update(message).digest("hex");

      const matched = await matchesAnySecret(message, sig, ["new-secret", "old-secret"]);
      expect(matched).toBe(true);
    });

    test("returns false when secrets array is empty or none match", async () => {
      const message = "vid.sub.1700003600";
      const sig = createHmac("sha256", "other-secret").update(message).digest("hex");

      await expect(matchesAnySecret(message, sig, [])).resolves.toBe(false);
      await expect(matchesAnySecret(message, sig, ["secret-1", "secret-2"])).resolves.toBe(false);
    });
  });

  describe("verifyTicket", () => {
    const nowSeconds = 1_700_000_000;
    const primarySecret = "primary-secret";
    const previousSecret = "previous-secret";

    function createSignedTicket(
      secret: string,
      overrides: Partial<Omit<Ticket, "sig">> = {},
    ): Ticket {
      const payload = {
        videoId: "video-123",
        subject: "user-1",
        exp: nowSeconds + 600,
        ...overrides,
      };
      const message = buildTicketMessage(payload);
      const sig = createHmac("sha256", secret).update(message).digest("hex");
      return { ...payload, sig };
    }

    test("returns true for a valid fresh ticket with primary secret", async () => {
      const ticket = createSignedTicket(primarySecret);
      const valid = await verifyTicket(ticket, [primarySecret], { nowSeconds });
      expect(valid).toBe(true);
    });

    test("accepts uppercase hex signatures", async () => {
      const ticket = createSignedTicket(primarySecret);
      const uppercaseTicket: Ticket = { ...ticket, sig: ticket.sig.toUpperCase() };
      const valid = await verifyTicket(uppercaseTicket, [primarySecret], { nowSeconds });
      expect(valid).toBe(true);
    });

    test("returns true for a valid ticket signed with previous secret", async () => {
      const ticket = createSignedTicket(previousSecret);
      const valid = await verifyTicket(ticket, [primarySecret, previousSecret], { nowSeconds });
      expect(valid).toBe(true);
    });

    test("returns false when signature is wrong", async () => {
      const ticket = createSignedTicket("wrong-secret");
      const valid = await verifyTicket(ticket, [primarySecret], { nowSeconds });
      expect(valid).toBe(false);
    });

    test("returns false when ticket is expired", async () => {
      const ticket = createSignedTicket(primarySecret, { exp: nowSeconds - 10 });
      const valid = await verifyTicket(ticket, [primarySecret], { nowSeconds });
      expect(valid).toBe(false);
    });

    test("returns false when exp exceeds maxAgeSeconds", async () => {
      const ticket = createSignedTicket(primarySecret, { exp: nowSeconds + 1000 });
      const valid = await verifyTicket(ticket, [primarySecret], {
        nowSeconds,
        maxAgeSeconds: 300,
      });
      expect(valid).toBe(false);
    });

    test("returns false when secrets array is empty", async () => {
      const ticket = createSignedTicket(primarySecret);
      const valid = await verifyTicket(ticket, [], { nowSeconds });
      expect(valid).toBe(false);
    });

    test("uses current system time when nowSeconds is omitted", async () => {
      vi.useFakeTimers();
      vi.setSystemTime(nowSeconds * 1000);
      const ticket = createSignedTicket(primarySecret, { exp: nowSeconds + 60 });

      const valid = await verifyTicket(ticket, [primarySecret]);
      expect(valid).toBe(true);
    });
  });
});
