import type { ChangedFile, ChangeKind } from "../core/types.js";

function kindFromStatus(status: string): ChangeKind | undefined {
  const code = status.charAt(0);
  switch (code) {
    case "A":
      return "added";
    case "M":
    case "T":
      return "modified";
    case "D":
      return "deleted";
    case "R":
      return "renamed";
    case "C":
      // Treat copies as added at the destination path.
      return "added";
    default:
      return undefined;
  }
}

/**
 * Parse `git diff --name-status -z` output into ChangedFile entries.
 *
 * Format (NUL-separated):
 * - Normal: STATUS\\0PATH\\0
 * - Rename/Copy: STATUS\\0OLD_PATH\\0NEW_PATH\\0
 */
export function parseNameStatusZ(stdout: string): ChangedFile[] {
  if (stdout.length === 0) {
    return [];
  }

  const parts = stdout.split("\0");
  // Trailing NUL yields an empty final segment.
  if (parts.length > 0 && parts[parts.length - 1] === "") {
    parts.pop();
  }

  const files: ChangedFile[] = [];
  let i = 0;
  while (i < parts.length) {
    const status = parts[i];
    if (status === undefined || status.length === 0) {
      i += 1;
      continue;
    }

    const kind = kindFromStatus(status);
    if (kind === undefined) {
      // Skip unknown status entries (and try to consume one path).
      i += 2;
      continue;
    }

    if (kind === "renamed" || status.startsWith("C")) {
      const previousPath = parts[i + 1];
      const path = parts[i + 2];
      if (previousPath === undefined || path === undefined) {
        break;
      }
      if (kind === "renamed") {
        files.push({ path, kind: "renamed", previousPath });
      } else {
        files.push({ path, kind: "added" });
      }
      i += 3;
      continue;
    }

    const path = parts[i + 1];
    if (path === undefined) {
      break;
    }
    files.push({ path, kind });
    i += 2;
  }

  return files;
}

/**
 * Parse `git ls-files -z --others --exclude-standard` into added files.
 */
export function parseNulPathsAsAdded(stdout: string): ChangedFile[] {
  if (stdout.length === 0) {
    return [];
  }
  const parts = stdout.split("\0").filter((p) => p.length > 0);
  return parts.map((path) => ({ path, kind: "added" as const }));
}

/**
 * Merge change lists, preferring the first occurrence of each path.
 */
export function mergeChangedFiles(primary: ChangedFile[], secondary: ChangedFile[]): ChangedFile[] {
  const seen = new Set(primary.map((f) => f.path));
  const merged = [...primary];
  for (const file of secondary) {
    if (!seen.has(file.path)) {
      seen.add(file.path);
      merged.push(file);
    }
  }
  return merged;
}
