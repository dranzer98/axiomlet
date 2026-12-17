import path from "node:path";
import type { PathResolver } from "./tsconfig-paths.js";

/**
 * Normalize a relative import specifier to a repository-relative path.
 * Bare package names are left unresolved unless a PathResolver maps them.
 */
export function resolveRelativeImport(filePath: string, specifier: string): string | undefined {
  if (!(specifier.startsWith("./") || specifier.startsWith("../"))) {
    return undefined;
  }
  const fileDir = path.posix.dirname(filePath.replaceAll("\\", "/"));
  let resolved = path.posix.normalize(path.posix.join(fileDir, specifier));
  if (resolved.startsWith("../") || resolved === "..") {
    return undefined;
  }
  if (resolved.startsWith("./")) {
    resolved = resolved.slice(2);
  }
  return resolved;
}

/**
 * Resolve an import specifier to a repository-relative path when possible.
 * Relative imports always win; otherwise path aliases from tsconfig/jsconfig.
 */
export function resolveImportPath(
  filePath: string,
  specifier: string,
  pathResolver?: PathResolver,
): string | undefined {
  const relative = resolveRelativeImport(filePath, specifier);
  if (relative !== undefined) {
    return relative;
  }
  if (pathResolver === undefined) {
    return undefined;
  }
  return pathResolver.resolveAlias(filePath, specifier);
}
