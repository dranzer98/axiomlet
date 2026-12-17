import { access } from "node:fs/promises";
import path from "node:path";
import {
  analyzePaths,
  defaultAnalyzerRegistry,
  type AnalysisResult,
  type AnalyzedFile,
  type AnalyzerRegistry,
  type ImportReference,
} from "../analyzers/index.js";
import type { PathResolver } from "../analyzers/shared/tsconfig-paths.js";

const EXTENSION_CANDIDATES = [
  "",
  ".ts",
  ".tsx",
  ".js",
  ".jsx",
  "/index.ts",
  "/index.tsx",
  "/index.js",
  "/index.jsx",
] as const;

const MAX_REEXPORT_DEPTH = 16;

function stripJsTsExtension(filePath: string): string {
  return filePath.replace(/\.(tsx|ts|jsx|js)$/i, "");
}

async function resolveExistingRelative(
  repositoryRoot: string,
  resolvedPath: string,
  registry: AnalyzerRegistry,
): Promise<string | undefined> {
  const normalized = resolvedPath.replaceAll("\\", "/");
  const bases = new Set<string>([normalized, stripJsTsExtension(normalized)]);
  for (const base of bases) {
    for (const suffix of EXTENSION_CANDIDATES) {
      const candidate = `${base}${suffix}`.replace(/\/{2,}/g, "/");
      if (registry.forFile(candidate) === undefined) {
        continue;
      }
      try {
        await access(path.resolve(repositoryRoot, candidate));
        return candidate;
      } catch {
        // try next candidate
      }
    }
  }
  return undefined;
}

function indexAnalyzedFiles(files: readonly AnalyzedFile[]): Map<string, AnalyzedFile> {
  const byPath = new Map<string, AnalyzedFile>();
  for (const file of files) {
    byPath.set(file.filePath, file);
    const stripped = stripJsTsExtension(file.filePath);
    if (!byPath.has(stripped)) {
      byPath.set(stripped, file);
    }
  }
  return byPath;
}

function lookupAnalyzed(
  byPath: Map<string, AnalyzedFile>,
  resolvedPath: string,
): AnalyzedFile | undefined {
  const normalized = resolvedPath.replaceAll("\\", "/");
  return (
    byPath.get(normalized) ??
    byPath.get(stripJsTsExtension(normalized)) ??
    byPath.get(`${stripJsTsExtension(normalized)}.ts`) ??
    byPath.get(`${stripJsTsExtension(normalized)}.tsx`) ??
    byPath.get(`${stripJsTsExtension(normalized)}.js`) ??
    byPath.get(`${stripJsTsExtension(normalized)}.jsx`)
  );
}

/**
 * For each direct import, follow re-export-only edges and append synthetic
 * references so policy rules see indirect barrel dependencies.
 */
export function enrichIndirectReExports(
  analysis: AnalysisResult,
  seedPaths: readonly string[],
): AnalysisResult {
  const byPath = indexAnalyzedFiles(analysis.files);
  const seedSet = new Set(seedPaths);
  const files: AnalyzedFile[] = analysis.files.map((file) => {
    if (!seedSet.has(file.filePath)) {
      return file;
    }

    const extras: ImportReference[] = [];
    const seenResolved = new Set<string>();

    for (const reference of file.imports) {
      if (reference.isTypeOnly === true) {
        continue;
      }
      if (reference.resolvedPath === undefined) {
        continue;
      }
      if (reference.viaReExport === true) {
        continue;
      }

      const queue: Array<{ path: string; depth: number }> = [
        { path: reference.resolvedPath, depth: 0 },
      ];
      const visited = new Set<string>();

      while (queue.length > 0) {
        const current = queue.shift();
        if (current === undefined) {
          break;
        }
        if (current.depth >= MAX_REEXPORT_DEPTH) {
          continue;
        }
        if (visited.has(current.path)) {
          continue;
        }
        visited.add(current.path);

        const target = lookupAnalyzed(byPath, current.path);
        if (target === undefined) {
          continue;
        }

        for (const edge of target.imports) {
          if (edge.isReExport !== true || edge.isTypeOnly === true) {
            continue;
          }
          if (edge.resolvedPath === undefined) {
            continue;
          }
          const resolved = edge.resolvedPath;
          if (!seenResolved.has(resolved)) {
            seenResolved.add(resolved);
            // Skip if the importer already has this resolved path directly.
            const alreadyDirect = file.imports.some(
              (entry) => entry.resolvedPath === resolved && entry.viaReExport !== true,
            );
            if (!alreadyDirect) {
              const synthetic: ImportReference = {
                specifier: reference.specifier,
                resolvedPath: resolved,
                location: { ...reference.location },
                viaReExport: true,
              };
              if (reference.isDynamic === true) {
                synthetic.isDynamic = true;
              }
              extras.push(synthetic);
            }
          }
          queue.push({ path: resolved, depth: current.depth + 1 });
        }
      }
    }

    if (extras.length === 0) {
      return file;
    }
    return {
      ...file,
      imports: [...file.imports, ...extras],
    };
  });

  return { files };
}

/**
 * Expand analyzable paths by following relative/aliased imports that exist on disk.
 * Ensures cycle detection and re-export enrichment can see modules outside the change set.
 */
export async function analyzeWithImportClosure(options: {
  repositoryRoot: string;
  seedPaths: string[];
  registry?: AnalyzerRegistry;
  pathResolver?: PathResolver;
  /** Safety bound on total files analyzed. */
  maxFiles?: number;
}): Promise<AnalysisResult> {
  const registry = options.registry ?? defaultAnalyzerRegistry;
  const maxFiles = options.maxFiles ?? 500;
  const analyzed = new Set<string>();
  const allFiles: AnalysisResult["files"] = [];
  let frontier = [...options.seedPaths]
    .filter((filePath) => registry.forFile(filePath) !== undefined)
    .sort((a, b) => a.localeCompare(b));

  while (frontier.length > 0 && analyzed.size < maxFiles) {
    const batch = frontier
      .filter((filePath) => !analyzed.has(filePath))
      .sort((a, b) => a.localeCompare(b));
    frontier = [];
    if (batch.length === 0) {
      break;
    }

    const limited = batch.slice(0, Math.max(0, maxFiles - analyzed.size));
    for (const filePath of limited) {
      analyzed.add(filePath);
    }

    const analyzeRequest = {
      repositoryRoot: options.repositoryRoot,
      filePaths: limited,
      ...(options.pathResolver !== undefined
        ? { pathResolver: options.pathResolver }
        : {}),
    };
    const result = await analyzePaths(registry, analyzeRequest);
    allFiles.push(...result.files);

    for (const file of result.files) {
      for (const reference of file.imports) {
        if (reference.isTypeOnly === true) {
          continue;
        }
        if (reference.resolvedPath === undefined) {
          continue;
        }
        const existing = await resolveExistingRelative(
          options.repositoryRoot,
          reference.resolvedPath,
          registry,
        );
        if (existing === undefined) {
          continue;
        }
        // Prefer the on-disk path (e.g. `.ts`) over the ESM specifier path (`.js`)
        // so policy globs that include extensions still match.
        reference.resolvedPath = existing;
        if (analyzed.has(existing)) {
          continue;
        }
        frontier.push(existing);
      }
    }
  }

  allFiles.sort((a, b) => a.filePath.localeCompare(b.filePath));
  const analysis = { files: allFiles };
  return enrichIndirectReExports(analysis, options.seedPaths);
}
