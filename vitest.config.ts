import path from "node:path";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: {
      "@": path.resolve(import.meta.dirname, "./src"),
      "tests@": path.resolve(import.meta.dirname, "./tests"),
    },
  },
  test: {
    include: ["tests/**/*.{test,spec}.ts"],
    passWithNoTests: true,
    pool: "threads",
    isolate: false,
    clearMocks: true,
    restoreMocks: true,
    unstubEnvs: true,
    unstubGlobals: true,
    testTimeout: 10000,
    setupFiles: ["./tests/setup.ts"],
    coverage: {
      provider: "v8",
      reporter: ["text", "json", "html"],
      thresholds: {
        lines: 100,
        functions: 100,
        branches: 100,
        statements: 100,
      },
      exclude: [
        "node_modules/**",
        "dist/**",
        "tests/**",
        ".oxlint/**",
        "**/*.config.*",
        "examples/**",
      ],
    },
  },
});
