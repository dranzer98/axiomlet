/**
 * Map file extensions to MVP language ids.
 * Language detection is routing only — policy evaluation must not depend on this.
 */

const EXTENSION_TO_LANGUAGE: Readonly<Record<string, string>> = {
  ".ts": "typescript",
  ".tsx": "typescript",
  ".js": "javascript",
  ".jsx": "javascript",
};

/**
 * Return the MVP language id for a path, or undefined when unsupported.
 */
export function detectLanguage(filePath: string): string | undefined {
  const base = filePath.replaceAll("\\", "/");
  const slash = base.lastIndexOf("/");
  const name = slash >= 0 ? base.slice(slash + 1) : base;
  const dot = name.lastIndexOf(".");
  if (dot <= 0) {
    return undefined;
  }
  const ext = name.slice(dot).toLowerCase();
  return EXTENSION_TO_LANGUAGE[ext];
}

/** Extensions covered by the MVP TypeScript analyzer. */
export const TYPESCRIPT_EXTENSIONS = [".ts", ".tsx"] as const;

/** Extensions covered by the MVP JavaScript analyzer. */
export const JAVASCRIPT_EXTENSIONS = [".js", ".jsx"] as const;
