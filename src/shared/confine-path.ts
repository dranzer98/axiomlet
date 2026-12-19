import path from "node:path";

/**
 * True when `absolutePath` resolves inside `repositoryRoot` (or is the root).
 */
export function isInsideRepository(repositoryRoot: string, absolutePath: string): boolean {
  const root = path.resolve(repositoryRoot);
  const resolved = path.resolve(absolutePath);
  const relative = path.relative(root, resolved);
  return relative === "" || (!relative.startsWith("..") && !path.isAbsolute(relative));
}

/**
 * Convert an absolute path inside the repository to a POSIX repository-relative path.
 */
export function toRepositoryRelativePath(repositoryRoot: string, absolutePath: string): string {
  const relative = path.relative(path.resolve(repositoryRoot), path.resolve(absolutePath));
  return relative.split(path.sep).join("/");
}
