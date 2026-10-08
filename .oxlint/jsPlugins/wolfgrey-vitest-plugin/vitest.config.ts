import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    include: [".oxlint/jsPlugins/wolfgrey-vitest-plugin/tests/**/*.test.ts"],
    coverage: {
      provider: "v8",
      include: [".oxlint/jsPlugins/wolfgrey-vitest-plugin/src/**/*.ts"],
      reporter: ["text", "json", "html"],
      thresholds: {
        100: true,
      },
    },
  },
});
