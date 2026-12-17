import type { AnalysisResult, AnalyzedFile } from "../analyzers/types.js";

export interface FindDependencyPathsOptions {
  /** Maximum hops to explore (default 32). */
  maxDepth?: number;
  /** Maximum paths to return (default 5). */
  maxPaths?: number;
  /** When true (default), skip type-only import edges. */
  ignoreTypeOnly?: boolean;
}

/**
 * Format a hop list as `a -> b -> c`.
 */
export function formatDependencyPath(nodes: readonly string[]): string {
  return nodes.join(" -> ");
}

/**
 * Build a deterministic adjacency map: filePath -> sorted unique resolved targets.
 */
export function buildImportAdjacency(
  files: readonly AnalyzedFile[],
  ignoreTypeOnly: boolean,
): Map<string, string[]> {
  const adjacency = new Map<string, Set<string>>();
  for (const file of files) {
    let targets = adjacency.get(file.filePath);
    if (targets === undefined) {
      targets = new Set<string>();
      adjacency.set(file.filePath, targets);
    }
    for (const reference of file.imports) {
      if (ignoreTypeOnly && reference.isTypeOnly === true) {
        continue;
      }
      if (reference.resolvedPath === undefined) {
        continue;
      }
      targets.add(reference.resolvedPath.replaceAll("\\", "/"));
    }
  }

  const result = new Map<string, string[]>();
  const keys = [...adjacency.keys()].sort((a, b) => a.localeCompare(b));
  for (const key of keys) {
    const targets = [...(adjacency.get(key) ?? [])].sort((a, b) => a.localeCompare(b));
    result.set(key, targets);
  }
  return result;
}

/**
 * Find dependency paths from `fromPath` to `toPath` in the analysis graph.
 * Returns paths sorted lexicographically by joined hop string (deterministic).
 * Each path includes endpoints.
 */
export function findDependencyPaths(
  analysis: AnalysisResult,
  fromPath: string,
  toPath: string,
  options: FindDependencyPathsOptions = {},
): string[][] {
  const maxDepth = options.maxDepth ?? 32;
  const maxPaths = options.maxPaths ?? 5;
  const ignoreTypeOnly = options.ignoreTypeOnly !== false;
  const from = fromPath.replaceAll("\\", "/");
  const to = toPath.replaceAll("\\", "/");

  if (from === to) {
    return [[from]];
  }

  const adjacency = buildImportAdjacency(analysis.files, ignoreTypeOnly);
  const found: string[][] = [];
  const queue: string[][] = [[from]];

  while (queue.length > 0 && found.length < maxPaths) {
    const path = queue.shift();
    if (path === undefined) {
      break;
    }
    const current = path[path.length - 1]!;
    if (path.length - 1 >= maxDepth) {
      continue;
    }
    const neighbors = adjacency.get(current) ?? [];
    for (const next of neighbors) {
      if (path.includes(next)) {
        continue;
      }
      const nextPath = [...path, next];
      if (next === to) {
        found.push(nextPath);
        if (found.length >= maxPaths) {
          break;
        }
        continue;
      }
      queue.push(nextPath);
    }
  }

  found.sort((a, b) => formatDependencyPath(a).localeCompare(formatDependencyPath(b)));
  return found;
}

/**
 * Build a full dependencyPath for a finding from an import reference when possible.
 * Prefers recorded `viaPath` hops; otherwise returns undefined (caller may BFS).
 */
export function dependencyPathFromReference(
  sourceFile: string,
  reference: { resolvedPath?: string; viaReExport?: boolean; viaPath?: string[] },
): string[] | undefined {
  if (reference.resolvedPath === undefined) {
    return undefined;
  }
  const target = reference.resolvedPath.replaceAll("\\", "/");
  const source = sourceFile.replaceAll("\\", "/");
  if (reference.viaReExport === true && reference.viaPath !== undefined) {
    return [source, ...reference.viaPath.map((hop) => hop.replaceAll("\\", "/")), target];
  }
  if (reference.viaReExport === true) {
    return [source, target];
  }
  return [source, target];
}
