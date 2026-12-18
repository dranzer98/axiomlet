import { access, readdir, stat } from "node:fs/promises";
import path from "node:path";
import { matchAnyGlob } from "./glob.js";

/** True when `absolutePath` is readable on disk. */
export async function pathExists(absolutePath: string): Promise<boolean> {
  try {
    await access(absolutePath);
    return true;
  } catch {
    return false;
  }
}

/**
 * Directory prefix to start walking before the first glob wildcard.
 */
export function globWalkRoot(pattern: string): string {
  const normalized = pattern.replaceAll("\\", "/");
  const wildcard = normalized.search(/[*?]/);
  if (wildcard < 0) {
    const slash = normalized.lastIndexOf("/");
    return slash >= 0 ? normalized.slice(0, slash) : "";
  }
  const before = normalized.slice(0, wildcard);
  const slash = before.lastIndexOf("/");
  return slash >= 0 ? before.slice(0, slash) : "";
}

async function walkFiles(absoluteDir: string, relativeDir: string): Promise<string[]> {
  let entries: string[];
  try {
    entries = await readdir(absoluteDir);
  } catch {
    return [];
  }

  const files: string[] = [];
  for (const name of entries.sort((a, b) => a.localeCompare(b))) {
    if (name === "node_modules" || name === ".git") {
      continue;
    }
    const childRel = relativeDir.length === 0 ? name : `${relativeDir}/${name}`;
    const childAbs = path.join(absoluteDir, name);
    let info;
    try {
      info = await stat(childAbs);
    } catch {
      continue;
    }
    if (info.isDirectory()) {
      if (name.startsWith(".") && name !== ".") {
        continue;
      }
      files.push(...(await walkFiles(childAbs, childRel.replaceAll("\\", "/"))));
      continue;
    }
    if (info.isFile()) {
      files.push(childRel.replaceAll("\\", "/"));
    }
  }
  return files;
}

/**
 * List repository-relative files that match any of the given globs.
 */
export async function listFilesMatchingGlobs(
  repositoryRoot: string,
  patterns: readonly string[],
): Promise<string[]> {
  const roots = new Set<string>();
  for (const pattern of patterns) {
    roots.add(globWalkRoot(pattern));
  }

  const candidates = new Set<string>();
  for (const root of [...roots].sort((a, b) => a.localeCompare(b))) {
    const absolute = root.length === 0 ? repositoryRoot : path.resolve(repositoryRoot, root);
    const walked = await walkFiles(absolute, root);
    for (const filePath of walked) {
      candidates.add(filePath);
    }
  }

  for (const pattern of patterns) {
    if (!/[*?]/.test(pattern)) {
      const normalized = pattern.replaceAll("\\", "/");
      if (await pathExists(path.resolve(repositoryRoot, normalized))) {
        candidates.add(normalized);
      }
    }
  }

  return [...candidates]
    .filter((filePath) => matchAnyGlob(patterns, filePath))
    .sort((a, b) => a.localeCompare(b));
}
