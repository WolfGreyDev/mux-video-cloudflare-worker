import { describe, expect, test } from "vitest";

import { formatWorkerName } from "../../../scripts/deploy/worker-name.js";

describe("worker-name", () => {
  describe("formatWorkerName", () => {
    test("formats standard account name with mux-video prefix", () => {
      expect(formatWorkerName("my-store")).toBe("mux-video-my-store");
    });

    test("converts uppercase and underscores to lowercase hyphens", () => {
      expect(formatWorkerName("My_Store_123")).toBe("mux-video-my-store-123");
    });

    test("trims leading and trailing hyphens from account name", () => {
      expect(formatWorkerName("--store--")).toBe("mux-video-store");
    });

    test("throws error when account name is empty or contains no valid characters", () => {
      expect(() => formatWorkerName("")).toThrow("Invalid account name for worker");
      expect(() => formatWorkerName("   ")).toThrow("Invalid account name for worker");
      expect(() => formatWorkerName("---")).toThrow("Invalid account name for worker");
      expect(() => formatWorkerName("@#$%^")).toThrow("Invalid account name for worker");
    });
  });
});
