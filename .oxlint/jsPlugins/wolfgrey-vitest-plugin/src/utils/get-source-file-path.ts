import path from "node:path";
import process from "node:process";

const TESTS_SLASH = "/tests/";
const TESTS_PREFIX = "tests/";

function resolveTestsMarker(normalized: string): string | null {
  if (normalized.startsWith(TESTS_PREFIX)) {
    return TESTS_PREFIX;
  }
  if (normalized.includes(TESTS_SLASH)) {
    return TESTS_SLASH;
  }
  return null;
}

function resolveSourceFromTests(
  normalized: string,
  marker: string,
  targetFilename: string,
): string {
  const testsIndex = normalized.indexOf(marker);
  const prefix = normalized.slice(0, testsIndex);
  const relFromTests = normalized.slice(testsIndex + marker.length);
  const dirName = path.dirname(relFromTests);

  return path.resolve(prefix || process.cwd(), dirName, targetFilename);
}

export function getSourceFilePath(testFilePath: string): string {
  const normalized = testFilePath.replaceAll("\\", "/");
  const parsed = path.parse(normalized);
  const cleanBase = parsed.name.replace(/\.(test|spec)$/, "");
  const marker = resolveTestsMarker(normalized);

  if (marker === null) {
    return path.join(parsed.dir, `${cleanBase}${parsed.ext}`);
  }

  return resolveSourceFromTests(normalized, marker, `${cleanBase}${parsed.ext}`);
}
