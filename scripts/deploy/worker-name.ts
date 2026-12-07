/**
 * Formats a sanitized Cloudflare Worker name from an account name.
 */
export function formatWorkerName(accountName: string): string {
  const lowered = accountName.toLowerCase();
  const replaced = lowered.replaceAll(/[^a-z0-9]+/g, "-");
  const sanitized = replaced.replaceAll(/^-+|-+$/g, "");

  if (!sanitized) {
    throw new Error("Invalid account name for worker");
  }

  return `mux-video-${sanitized}`;
}
