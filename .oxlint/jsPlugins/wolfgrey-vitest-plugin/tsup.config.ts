import fs from "node:fs/promises";
import path from "node:path";
import { defineConfig, type Options } from "tsup";

export default defineConfig((): Options => {
  return {
    entry: [path.resolve(import.meta.dirname, "src/index.ts")],
    outDir: path.resolve(import.meta.dirname, "dist"),
    tsconfig: path.resolve(import.meta.dirname, "tsconfig.json"),
    format: ["esm"],
    dts: false,
    clean: true,
    target: "esnext",
    outExtension(): { js: string } {
      return {
        js: ".mjs",
      };
    },
    async onSuccess(): Promise<void> {
      const dtsPath = path.resolve(import.meta.dirname, "dist/index.d.ts");
      const dtsContent =
        'declare const plugin: import("@oxlint/plugins").Plugin;\nexport default plugin;\n';
      await fs.writeFile(dtsPath, dtsContent, "utf8");
    },
  };
});
