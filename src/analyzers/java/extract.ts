import type { ImportReference } from "../types.js";
import { blankOutComments, locationAt, sortImports } from "../shared/import-utils.js";
import { JAVA_SOURCE_ROOTS, joinUnderDir, packageSpecifierToPath } from "../shared/package-path.js";

const IMPORT_RE = /^\s*import\s+(static\s+)?([\w.]+?)(\.\*)?\s*;/;

/**
 * True for likely field/method members on static imports (camelCase or ALL_CAPS).
 */
function isLikelyMemberSegment(segment: string): boolean {
  if (segment.length === 0) {
    return false;
  }
  const first = segment[0] ?? "";
  if (first === first.toLowerCase() && first !== first.toUpperCase()) {
    return true;
  }
  return segment === segment.toUpperCase() && /[A-Z]/.test(segment);
}

/**
 * For `import static pkg.Type.MEMBER`, return the type name `pkg.Type`.
 * Wildcard and plain type imports are returned unchanged.
 */
export function normalizeJavaImportSpecifier(
  raw: string,
  isStatic: boolean,
  isWildcard: boolean,
): string {
  if (isWildcard || !isStatic) {
    return raw;
  }
  const parts = raw.split(".");
  if (parts.length < 2) {
    return raw;
  }
  const last = parts[parts.length - 1] ?? "";
  if (isLikelyMemberSegment(last)) {
    return parts.slice(0, -1).join(".");
  }
  // static import of a nested type remains as-is
  return raw;
}

/**
 * Candidate .java paths for a type import under common source roots.
 * Wildcard imports (`com.example.*`) have no candidates.
 */
export function javaImportCandidates(specifier: string, isWildcard: boolean): string[] {
  if (isWildcard) {
    return [];
  }
  const packagePath = packageSpecifierToPath(specifier);
  const candidates: string[] = [];
  const seen = new Set<string>();
  for (const root of JAVA_SOURCE_ROOTS) {
    const candidate = joinUnderDir(root === "" ? "." : root, `${packagePath}.java`);
    if (candidate === undefined || seen.has(candidate)) {
      continue;
    }
    seen.add(candidate);
    candidates.push(candidate);
  }
  if (candidates.length === 0) {
    candidates.push(`${packagePath}.java`);
  }
  return candidates;
}

/**
 * Resolve a Java type import to a likely .java path under common source roots.
 * Wildcard imports (`com.example.*`) are left unresolved.
 */
export function resolveJavaImport(specifier: string, isWildcard: boolean): string | undefined {
  return javaImportCandidates(specifier, isWildcard)[0];
}

/**
 * Extract Java import declarations into normalized ImportReferences.
 */
export function extractJavaImports(content: string, filePath: string): ImportReference[] {
  void filePath;
  const cleaned = blankOutComments(content, { lineComment: "//", blockComments: true });
  const imports: ImportReference[] = [];
  const lines = cleaned.split(/\r?\n/);

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i] ?? "";
    const match = line.match(IMPORT_RE);
    if (match === null) {
      continue;
    }
    const isStatic = Boolean(match[1]);
    const raw = match[2] ?? "";
    const isWildcard = match[3] === ".*";
    const specifier = normalizeJavaImportSpecifier(raw, isStatic, isWildcard);
    const reported = isWildcard ? `${specifier}.*` : specifier;
    const column = line.indexOf(raw) + 1;
    const reference: ImportReference = {
      specifier: reported,
      location: locationAt(i + 1, Math.max(1, column), Math.max(1, column) + reported.length),
    };
    const resolved = resolveJavaImport(specifier, isWildcard);
    if (resolved !== undefined) {
      reference.resolvedPath = resolved;
    }
    imports.push(reference);
  }

  return sortImports(imports);
}
