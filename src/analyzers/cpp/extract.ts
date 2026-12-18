import path from "node:path";
import type { ImportReference } from "../types.js";
import { blankOutComments, locationAt, sortImports } from "../shared/import-utils.js";
import { joinUnderDir, resolveRelativeModule } from "../shared/package-path.js";

export interface CppExtractedImport {
  reference: ImportReference;
  kind: "quoted" | "angle";
  /** Relative path candidates for quoted includes (existence checked by analyzer). */
  resolveCandidates?: string[];
}

export interface CppExtractOptions {
  /** Extra include directories (repo-relative) from config / compile_commands. */
  includePaths?: readonly string[];
}

const INCLUDE_RE = /^\s*#\s*include(?:_next)?\s*(?:("([^"\n]+)")|(<([^>\n]+)>))/;

/**
 * Limited `#if 0` / `#ifdef` nesting tracker. Disabled regions are skipped.
 * Not a full preprocessor: macro-expanded includes are out of scope for level 1.
 */
export function isLineInDisabledRegion(lines: readonly string[], lineIndex: number): boolean {
  const stack: boolean[] = [];
  for (let i = 0; i <= lineIndex; i += 1) {
    const trimmed = (lines[i] ?? "").trim();
    const ifMatch = trimmed.match(/^#\s*if\s+(.+)$/);
    if (ifMatch !== null) {
      const expr = (ifMatch[1] ?? "").trim();
      const parentDisabled = stack.some((disabled) => disabled);
      const selfDisabled = parentDisabled || /^0\b/.test(expr) || expr === "0";
      stack.push(selfDisabled);
      continue;
    }
    if (/^#\s*ifdef\b/.test(trimmed) || /^#\s*ifndef\b/.test(trimmed)) {
      const parentDisabled = stack.some((disabled) => disabled);
      stack.push(parentDisabled);
      continue;
    }
    if (/^#\s*elif\b/.test(trimmed)) {
      if (stack.length === 0) {
        continue;
      }
      const parentDisabled = stack.slice(0, -1).some((disabled) => disabled);
      const expr = trimmed.replace(/^#\s*elif\s+/, "").trim();
      stack[stack.length - 1] = parentDisabled || /^0\b/.test(expr) || expr === "0";
      continue;
    }
    if (/^#\s*else\b/.test(trimmed)) {
      if (stack.length === 0) {
        continue;
      }
      const parentDisabled = stack.slice(0, -1).some((disabled) => disabled);
      const wasDisabled = stack[stack.length - 1] === true;
      stack[stack.length - 1] = parentDisabled || !wasDisabled;
      continue;
    }
    if (/^#\s*endif\b/.test(trimmed)) {
      stack.pop();
    }
  }
  return stack.some((disabled) => disabled);
}

/**
 * Resolve a quoted include to a repository-relative candidate next to the source file.
 */
export function quotedIncludeCandidate(filePath: string, specifier: string): string | undefined {
  const relative = resolveRelativeModule(
    filePath,
    specifier.startsWith(".") ? specifier : `./${specifier}`,
  );
  if (relative !== undefined) {
    return relative;
  }
  const dir = path.posix.dirname(filePath.replaceAll("\\", "/"));
  return joinUnderDir(dir === "." ? "." : dir, specifier.replaceAll("\\", "/"));
}

/**
 * Candidates for an angle include given configured include directories.
 */
export function angleIncludeCandidates(
  specifier: string,
  includePaths: readonly string[],
): string[] {
  const results: string[] = [];
  for (const includePath of includePaths) {
    const joined = joinUnderDir(includePath === "" ? "." : includePath, specifier);
    if (joined !== undefined) {
      results.push(joined);
    }
  }
  return results;
}

/**
 * Extract `#include` / `#include_next` directives (level 1 syntax-aware).
 */
export function extractCppImports(
  content: string,
  filePath: string,
  options?: CppExtractOptions,
): CppExtractedImport[] {
  const cleaned = blankOutComments(content, { lineComment: "//", blockComments: true });
  const lines = cleaned.split(/\r?\n/);
  const includePaths = options?.includePaths ?? [];
  const out: CppExtractedImport[] = [];

  for (let i = 0; i < lines.length; i += 1) {
    if (isLineInDisabledRegion(lines, i)) {
      continue;
    }
    const line = lines[i] ?? "";
    const match = line.match(INCLUDE_RE);
    if (match === null) {
      continue;
    }
    const isQuoted = match[1] !== undefined;
    const specifier = isQuoted ? (match[2] ?? "") : (match[4] ?? "");
    if (specifier.length === 0) {
      continue;
    }
    const column = line.indexOf(specifier) + 1;
    const reference: ImportReference = {
      specifier,
      location: locationAt(i + 1, Math.max(1, column), Math.max(1, column) + specifier.length),
    };

    if (isQuoted) {
      const candidates: string[] = [];
      const local = quotedIncludeCandidate(filePath, specifier);
      if (local !== undefined) {
        candidates.push(local);
      }
      // After the including file's directory, search configured -I paths (compiler-like).
      for (const fromInclude of angleIncludeCandidates(specifier, includePaths)) {
        if (!candidates.includes(fromInclude)) {
          candidates.push(fromInclude);
        }
      }
      out.push({
        reference,
        kind: "quoted",
        ...(candidates.length > 0 ? { resolveCandidates: candidates } : {}),
      });
    } else {
      const candidates = angleIncludeCandidates(specifier, includePaths);
      out.push({
        reference,
        kind: "angle",
        ...(candidates.length > 0 ? { resolveCandidates: candidates } : {}),
      });
    }
  }

  return sortCppExtracted(out);
}

function sortCppExtracted(items: CppExtractedImport[]): CppExtractedImport[] {
  const sortedRefs = sortImports(items.map((item) => item.reference));
  const byRef = new Map(items.map((item) => [item.reference, item]));
  return sortedRefs
    .map((ref) => byRef.get(ref))
    .filter((item): item is CppExtractedImport => item !== undefined);
}
