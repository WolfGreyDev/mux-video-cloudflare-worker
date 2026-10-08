import path from "node:path";
import process from "node:process";

const TARGET_ROOTS = new Set(["src", "scripts"]);

function findRootIndex(segments: readonly string[]): number {
  return segments.findIndex((segment) => TARGET_ROOTS.has(segment));
}

function buildResolvedTestPath(
  segments: readonly string[],
  rootIndex: number,
  parsed: path.ParsedPath,
): string {
  const prefix = segments.slice(0, rootIndex).join("/");
  const dirName = path.dirname(segments.slice(rootIndex).join("/"));
  return path.resolve(
    prefix || process.cwd(),
    "tests",
    dirName,
    `${parsed.name}.test${parsed.ext}`,
  );
}

export function getTestFilePath(sourceFilePath: string): string {
  const normalized = sourceFilePath.replaceAll("\\", "/");
  const parsed = path.parse(normalized);
  const segments = normalized.split("/");
  const rootIndex = findRootIndex(segments);

  if (rootIndex === -1) {
    return path.join(parsed.dir, `${parsed.name}.test${parsed.ext}`);
  }

  return buildResolvedTestPath(segments, rootIndex, parsed);
}
