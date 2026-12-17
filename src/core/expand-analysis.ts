import { access } from "node:fs/promises";
import path from "node:path";
import {
  analyzePaths,
  defaultAnalyzerRegistry,
  type AnalysisResult,
  type AnalyzerRegistry,
} from "../analyzers/index.js";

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

/**
 * Expand analyzable paths by following relative imports that exist on disk.
 * Ensures cycle detection can see modules outside the change set.
 */
export async function analyzeWithImportClosure(options: {
  repositoryRoot: string;
  seedPaths: string[];
  registry?: AnalyzerRegistry;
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

    const result = await analyzePaths(registry, {
      repositoryRoot: options.repositoryRoot,
      filePaths: limited,
    });
    allFiles.push(...result.files);

    for (const file of result.files) {
      for (const reference of file.imports) {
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
  return { files: allFiles };
}
