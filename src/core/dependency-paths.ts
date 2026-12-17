import type { AnalysisResult, AnalyzedFile, ImportReference } from "../analyzers/types.js";

export interface FindDependencyPathsOptions {
  /** Maximum hops to explore (default 32). */
  maxDepth?: number;
  /** Maximum paths to return (default 5). */
  maxPaths?: number;
  /** When true (default), skip type-only import edges. */
  ignoreTypeOnly?: boolean;
}

export type DependencyPathKind = "direct" | "re-export" | "transitive";

/**
 * Explains how a source file reaches a resolved import target.
 * Prefer this over assembling hop lists in individual rules.
 */
export interface DependencyPathExplanation {
  /** Full hop list including endpoints. */
  path: string[];
  kind: DependencyPathKind;
  /**
   * Additional distinct paths from the analysis graph (excluding `path`),
   * sorted lexicographically by joined hop string.
   */
  alternates: string[][];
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
 * Prefers recorded `viaPath` hops; otherwise returns a direct edge.
 * Prefer {@link explainDependencyPath} when an analysis graph is available.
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

function normalizePath(filePath: string): string {
  return filePath.replaceAll("\\", "/");
}

/**
 * Explain how `sourceFile` reaches `reference.resolvedPath`.
 *
 * Priority:
 * 1. Recorded re-export `viaPath` (kind `re-export`)
 * 2. Shortest BFS path(s) from the analysis graph (`direct` or `transitive`)
 * 3. Direct `[source, target]` fallback when the graph has no path
 */
export function explainDependencyPath(
  analysis: AnalysisResult | undefined,
  sourceFile: string,
  reference: Pick<ImportReference, "resolvedPath" | "viaReExport" | "viaPath">,
  options: FindDependencyPathsOptions = {},
): DependencyPathExplanation | undefined {
  if (reference.resolvedPath === undefined) {
    return undefined;
  }
  const source = normalizePath(sourceFile);
  const target = normalizePath(reference.resolvedPath);
  const maxPaths = options.maxPaths ?? 5;

  if (reference.viaReExport === true) {
    const path =
      reference.viaPath !== undefined && reference.viaPath.length > 0
        ? [source, ...reference.viaPath.map(normalizePath), target]
        : [source, target];
    const primaryKey = formatDependencyPath(path);
    let alternates: string[][] = [];
    if (analysis !== undefined) {
      const found = findDependencyPaths(analysis, source, target, options).filter(
        (candidate) => formatDependencyPath(candidate) !== primaryKey,
      );
      alternates = found.slice(0, Math.max(0, maxPaths - 1));
    }
    return { path, kind: "re-export", alternates };
  }

  if (analysis !== undefined) {
    const found = findDependencyPaths(analysis, source, target, options);
    if (found.length > 0) {
      const path = found[0]!;
      const kind: DependencyPathKind = path.length > 2 ? "transitive" : "direct";
      return { path, kind, alternates: found.slice(1) };
    }
  }

  return { path: [source, target], kind: "direct", alternates: [] };
}

/**
 * Compact message note for a dependency explanation.
 * Full hop lists belong on `Finding.dependencyPath` (reporters print them).
 */
export function formatDependencyPathNote(
  explanation: DependencyPathExplanation | undefined,
  specifier?: string,
): string {
  if (explanation === undefined) {
    return specifier !== undefined && specifier.length > 0 ? ` (via "${specifier}")` : "";
  }

  const hops = Math.max(0, explanation.path.length - 1);
  const alternateNote =
    explanation.alternates.length > 0 ? `; ${explanation.alternates.length} alternate path(s)` : "";

  if (explanation.kind === "re-export") {
    if (hops > 1) {
      return ` via re-export (${hops} hops${alternateNote})`;
    }
    return ` via re-export${alternateNote}`;
  }

  if (explanation.kind === "transitive") {
    return ` via transitive import (${hops} hops${alternateNote})`;
  }

  if (specifier !== undefined && specifier.length > 0) {
    return ` (via "${specifier}")`;
  }
  return "";
}
