/**
 * Minimal deterministic glob matching for repository-relative paths.
 * Supports `*` (single path segment) and `**` (zero or more segments).
 * No external dependency.
 */

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Convert a glob pattern to a RegExp that matches the entire path.
 * Capturing groups are emitted for each `*` / `**` wildcard (in order).
 */
export function globToRegExp(pattern: string): RegExp {
  const normalized = pattern.replaceAll("\\", "/");
  let source = "^";
  let i = 0;
  while (i < normalized.length) {
    if (normalized.startsWith("**/", i)) {
      source += "(?:(.+)/)?";
      i += 3;
      continue;
    }
    if (normalized.slice(i, i + 2) === "**") {
      source += "(.*)";
      i += 2;
      continue;
    }
    if (normalized[i] === "*") {
      source += "([^/]*)";
      i += 1;
      continue;
    }
    source += escapeRegExp(normalized[i] ?? "");
    i += 1;
  }
  source += "$";
  return new RegExp(source);
}

/**
 * Return true when `path` matches `pattern` (full-path match).
 */
export function matchGlob(pattern: string, filePath: string): boolean {
  const normalizedPath = filePath.replaceAll("\\", "/");
  return globToRegExp(pattern).test(normalizedPath);
}

/**
 * Return true when any pattern matches the path.
 */
export function matchAnyGlob(patterns: readonly string[], filePath: string): boolean {
  return patterns.some((pattern) => matchGlob(pattern, filePath));
}

/**
 * Map a path that matched `sourcePattern` onto `targetPattern` by substituting
 * captured wildcards in order. Returns undefined when the path does not match.
 *
 * Example: mapGlobPath("src/a/b.ts", "src/**\/*.ts", "tests/**\/*.test.ts")
 *       → "tests/a/b.test.ts"
 */
export function mapGlobPath(
  filePath: string,
  sourcePattern: string,
  targetPattern: string,
): string | undefined {
  const normalizedPath = filePath.replaceAll("\\", "/");
  const match = globToRegExp(sourcePattern).exec(normalizedPath);
  if (match === null) {
    return undefined;
  }

  const captures = match.slice(1).map((value) => value ?? "");
  let captureIndex = 0;
  let result = "";
  const target = targetPattern.replaceAll("\\", "/");
  let i = 0;
  while (i < target.length) {
    if (target.startsWith("**/", i)) {
      const capture = captures[captureIndex] ?? "";
      captureIndex += 1;
      result += capture.length > 0 ? `${capture}/` : "";
      i += 3;
      continue;
    }
    if (target.slice(i, i + 2) === "**") {
      result += captures[captureIndex] ?? "";
      captureIndex += 1;
      i += 2;
      continue;
    }
    if (target[i] === "*") {
      result += captures[captureIndex] ?? "";
      captureIndex += 1;
      i += 1;
      continue;
    }
    result += target[i] ?? "";
    i += 1;
  }
  return result.replace(/\/{2,}/g, "/");
}

/**
 * Expand a required companion path. Literal paths (no `*`) are normalized;
 * patterns with wildcards are mapped from `changedPath` via `when` → `required`.
 */
export function expandRequiredPath(
  changedPath: string,
  when: string,
  required: string,
): string | undefined {
  if (!required.includes("*")) {
    return required.replaceAll("\\", "/");
  }
  return mapGlobPath(changedPath, when, required);
}
