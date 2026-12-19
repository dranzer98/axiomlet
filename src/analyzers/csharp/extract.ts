import type { ImportReference } from "../types.js";
import { blankOutComments, locationAt, sortImports } from "../shared/import-utils.js";
import {
  CSHARP_SOURCE_ROOTS,
  joinUnderDir,
  packageSpecifierToPath,
} from "../shared/package-path.js";

const USING_RE = /^\s*using\s+(static\s+)?([\w.]+)\s*;/;

/**
 * Candidate .cs paths for a type-like using under common source roots.
 * Namespace-only usings (single segment or no type-like final segment) have none.
 */
export function csharpUsingCandidates(specifier: string): string[] {
  const segments = specifier.split(".");
  if (segments.length < 2) {
    return [];
  }
  const last = segments[segments.length - 1] ?? "";
  const first = last[0] ?? "";
  const looksLikeType =
    last.length > 0 && first === first.toUpperCase() && first !== first.toLowerCase();
  if (!looksLikeType) {
    return [];
  }
  const packagePath = packageSpecifierToPath(specifier);
  const candidates: string[] = [];
  const seen = new Set<string>();
  for (const root of CSHARP_SOURCE_ROOTS) {
    const candidate = joinUnderDir(root === "" ? "." : root, `${packagePath}.cs`);
    if (candidate === undefined || seen.has(candidate)) {
      continue;
    }
    seen.add(candidate);
    candidates.push(candidate);
  }
  if (candidates.length === 0) {
    candidates.push(`${packagePath}.cs`);
  }
  return candidates;
}

/**
 * Resolve a C# using directive to a likely .cs path under common source roots.
 * Namespace-only usings (single segment or no type-like final segment) stay unresolved.
 */
export function resolveCsharpUsing(specifier: string): string | undefined {
  return csharpUsingCandidates(specifier)[0];
}

/**
 * Extract C# using directives into normalized ImportReferences.
 */
export function extractCsharpImports(content: string, filePath: string): ImportReference[] {
  void filePath;
  const cleaned = blankOutComments(content, { lineComment: "//", blockComments: true });
  const imports: ImportReference[] = [];
  const lines = cleaned.split(/\r?\n/);

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i] ?? "";
    // Skip using-alias and using-declaration forms that are not simple namespaces.
    if (/^\s*using\s*\(/.test(line) || /^\s*using\s+[\w.]+\s*=/.test(line)) {
      continue;
    }
    const match = line.match(USING_RE);
    if (match === null) {
      continue;
    }
    const specifier = match[2] ?? "";
    const column = line.indexOf(specifier) + 1;
    const reference: ImportReference = {
      specifier,
      location: locationAt(i + 1, Math.max(1, column), Math.max(1, column) + specifier.length),
    };
    const resolved = resolveCsharpUsing(specifier);
    if (resolved !== undefined) {
      reference.resolvedPath = resolved;
    }
    imports.push(reference);
  }

  return sortImports(imports);
}
