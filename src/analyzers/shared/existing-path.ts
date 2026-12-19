import type { FileContentProvider } from "../../git/content.js";

/**
 * Return the first repository-relative candidate that exists in the snapshot.
 */
export async function firstExistingPath(
  content: FileContentProvider,
  candidates: readonly string[],
): Promise<string | undefined> {
  for (const candidate of candidates) {
    try {
      if (await content.exists(candidate)) {
        return candidate;
      }
    } catch {
      // try next candidate
    }
  }
  return undefined;
}
