import type { ImportReference } from "../types.js";
import { blankOutComments, locationAt, sortImports } from "../shared/import-utils.js";
import {
  CSHARP_SOURCE_ROOTS,
  joinUnderDir,
  packageSpecifierToPath,
} from "../shared/package-path.js";

const USING_RE = /^\s*using\s+(static\s+)?([\w.]+)\s*;/;

function looksLikeTypeName(segment: string): boolean {
  if (segment.length === 0) {
    return false;
  }
  const first = segment[0] ?? "";
  return first === first.toUpperCase() && first !== first.toLowerCase();
}

function uniqueCandidates(specifier: string, suffix: string): string[] {
  const packagePath = packageSpecifierToPath(specifier);
  const candidates: string[] = [];
  const seen = new Set<string>();
  for (const root of CSHARP_SOURCE_ROOTS) {
    const candidate = joinUnderDir(root === "" ? "." : root, `${packagePath}${suffix}`);
    if (candidate === undefined || seen.has(candidate)) {
      continue;
    }
    seen.add(candidate);
    candidates.push(candidate);
  }
  if (candidates.length === 0 && suffix.length > 0) {
    candidates.push(`${packagePath}${suffix}`);
  } else if (candidates.length === 0) {
    candidates.push(packagePath);
  }
  return candidates;
}

/**
 * Candidate .cs paths for a type-like using under common source roots.
 * Single-segment usings such as `using Infra;` have no type-file candidates.
 */
export function csharpUsingCandidates(specifier: string): string[] {
  const segments = specifier.split(".");
  if (segments.length < 2) {
    return [];
  }
  const last = segments[segments.length - 1] ?? "";
  if (!looksLikeTypeName(last)) {
    return [];
  }
  return uniqueCandidates(specifier, ".cs");
}

/**
 * File candidates for a namespace-only using, including single-segment names.
 * `using Infra;` tries `Infra.cs` under common source roots.
 */
export function csharpNamespaceFileCandidates(specifier: string): string[] {
  return uniqueCandidates(specifier, ".cs");
}

/**
 * Directory candidates for a namespace-only using under common source roots.
 * `using Infra;` tries `Infra`, `src/Infra`, and `src/main/csharp/Infra`.
 */
export function csharpNamespaceDirectoryCandidates(specifier: string): string[] {
  return uniqueCandidates(specifier, "");
}

/**
 * Resolve a C# using directive to a likely .cs path under common source roots.
 * Namespace-only usings have no extract-time type path; snapshot lookup fills them in.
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
