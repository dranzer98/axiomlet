import path from "node:path";
import { resolveRelativeImport } from "./resolve-import.js";

/**
 * Convert a dotted or slash-separated package/module specifier into a
 * repository-relative path candidate (without forcing an extension).
 */
export function packageSpecifierToPath(specifier: string): string {
  return specifier.replaceAll(".", "/").replaceAll("\\", "/").replace(/^\/+/, "");
}

/**
 * Resolve a relative module path (./ or ../) to a repository-relative path.
 */
export function resolveRelativeModule(filePath: string, specifier: string): string | undefined {
  return resolveRelativeImport(filePath, specifier);
}

/**
 * Join a package-like path under a directory, staying within the repository.
 */
export function joinUnderDir(baseDir: string, packagePath: string): string | undefined {
  const normalizedBase = baseDir.replaceAll("\\", "/").replace(/\/+$/, "");
  const joined = path.posix.normalize(
    normalizedBase.length === 0 || normalizedBase === "."
      ? packagePath
      : path.posix.join(normalizedBase, packagePath),
  );
  if (joined.startsWith("../") || joined === "..") {
    return undefined;
  }
  return joined.startsWith("./") ? joined.slice(2) : joined;
}

/**
 * Walk from the file's directory up to the repository root, yielding each dir.
 */
export function ancestorDirs(filePath: string): string[] {
  const normalized = filePath.replaceAll("\\", "/");
  const dirs: string[] = [];
  let current = path.posix.dirname(normalized);
  while (true) {
    dirs.push(current === "." ? "" : current);
    if (current === "." || current === "") {
      break;
    }
    const parent = path.posix.dirname(current);
    if (parent === current) {
      break;
    }
    current = parent;
  }
  return dirs;
}

/** Conventional Java source roots (most specific first). */
export const JAVA_SOURCE_ROOTS = ["src/main/java", "src", ""] as const;

/** Conventional C# source roots (repo-relative package path first). */
export const CSHARP_SOURCE_ROOTS = ["", "src", "src/main/csharp"] as const;
