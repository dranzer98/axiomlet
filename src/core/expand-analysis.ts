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
import type { FileContentProvider } from "../git/content.js";
import {
  createWorkingTreeContentProvider,
  listSnapshotFilesMatchingGlobs,
} from "../git/content.js";

const LEGACY_JS_TS_SUFFIXES = [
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

function stripKnownExtension(filePath: string, extensions: readonly string[]): string {
  const lower = filePath.toLowerCase();
  for (const ext of extensions) {
    if (lower.endsWith(ext.toLowerCase())) {
      return filePath.slice(0, filePath.length - ext.length);
    }
  }
  return filePath;
}

function buildExtensionCandidates(registry: AnalyzerRegistry): string[] {
  const extensions = registry.allExtensions();
  const candidates = new Set<string>(["", ...LEGACY_JS_TS_SUFFIXES]);
  for (const ext of extensions) {
    candidates.add(ext);
    if (ext === ".js" || ext === ".ts" || ext === ".jsx" || ext === ".tsx") {
      candidates.add(`/index${ext}`);
    }
    if (ext === ".py") {
      candidates.add(`/__init__.py`);
    }
  }
  return [...candidates].sort((a, b) => a.localeCompare(b));
}

async function resolveExistingRelative(
  repositoryRoot: string,
  resolvedPath: string,
  registry: AnalyzerRegistry,
  content: FileContentProvider,
): Promise<string | undefined> {
  void path.resolve(repositoryRoot);
  const normalized = resolvedPath.replaceAll("\\", "/");
  const extensions = registry.allExtensions();
  const bases = new Set<string>([normalized, stripKnownExtension(normalized, extensions)]);
  const suffixes = buildExtensionCandidates(registry);
  for (const base of bases) {
    for (const suffix of suffixes) {
      const candidate = `${base}${suffix}`.replace(/\/{2,}/g, "/");
      if (registry.forFile(candidate) === undefined) {
        continue;
      }
      try {
        if (await content.exists(candidate)) {
          return candidate;
        }
      } catch {
        // try next candidate
      }
    }
  }

  // Go (and similar) package imports resolve to a directory. Pick a deterministic
  // source file in that directory so layer/package globs such as `src/infra/**` match.
  if (registry.forFile(`${normalized}/file.go`) !== undefined) {
    try {
      const listed = await listSnapshotFilesMatchingGlobs(content, [`${normalized}/*`]);
      const match = listed
        .map((entry) => entry.replaceAll("\\", "/"))
        .filter((entry) => registry.forFile(entry) !== undefined)
        .sort((a, b) => a.localeCompare(b))[0];
      if (match !== undefined) {
        return match;
      }
    } catch {
      // keep unresolved
    }
  }
  return undefined;
}

function indexAnalyzedFiles(
  files: readonly AnalyzedFile[],
  registry: AnalyzerRegistry,
): Map<string, AnalyzedFile> {
  const byPath = new Map<string, AnalyzedFile>();
  const extensions = registry.allExtensions();
  for (const file of files) {
    byPath.set(file.filePath, file);
    const stripped = stripKnownExtension(file.filePath, extensions);
    if (!byPath.has(stripped)) {
      byPath.set(stripped, file);
    }
  }
  return byPath;
}

function lookupAnalyzed(
  byPath: Map<string, AnalyzedFile>,
  resolvedPath: string,
  registry: AnalyzerRegistry,
): AnalyzedFile | undefined {
  const normalized = resolvedPath.replaceAll("\\", "/");
  const extensions = registry.allExtensions();
  const stripped = stripKnownExtension(normalized, extensions);
  const direct = byPath.get(normalized) ?? byPath.get(stripped);
  if (direct !== undefined) {
    return direct;
  }
  for (const ext of extensions) {
    const hit = byPath.get(`${stripped}${ext}`);
    if (hit !== undefined) {
      return hit;
    }
  }
  return undefined;
}

/**
 * For each direct import, follow re-export-only edges and append synthetic
 * references so policy rules see indirect barrel dependencies.
 */
export function enrichIndirectReExports(
  analysis: AnalysisResult,
  seedPaths: readonly string[],
  registry: AnalyzerRegistry = defaultAnalyzerRegistry,
): AnalysisResult {
  const byPath = indexAnalyzedFiles(analysis.files, registry);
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

      const queue: Array<{ path: string; depth: number; hops: string[] }> = [
        { path: reference.resolvedPath, depth: 0, hops: [] },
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

        const target = lookupAnalyzed(byPath, current.path, registry);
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
          const viaPath = [...current.hops, current.path];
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
                viaPath,
              };
              if (reference.isDynamic === true) {
                synthetic.isDynamic = true;
              }
              extras.push(synthetic);
            }
          }
          queue.push({ path: resolved, depth: current.depth + 1, hops: viaPath });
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
  /** Snapshot-aware content; defaults to working tree. */
  content?: FileContentProvider;
  /** Safety bound on total files analyzed. */
  maxFiles?: number;
}): Promise<AnalysisResult> {
  const registry = options.registry ?? defaultAnalyzerRegistry;
  const content = options.content ?? createWorkingTreeContentProvider(options.repositoryRoot);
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
      content,
      ...(options.pathResolver !== undefined ? { pathResolver: options.pathResolver } : {}),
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
          content,
        );
        if (existing === undefined) {
          continue;
        }
        // Prefer the snapshot path (e.g. `.ts`) over the ESM specifier path (`.js`)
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
  return enrichIndirectReExports(analysis, options.seedPaths, registry);
}
