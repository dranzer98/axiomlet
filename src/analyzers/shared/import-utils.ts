import type { SourceLocation } from "../../core/types.js";
import type { ImportReference } from "../types.js";

export function locationAt(line: number, column: number, endColumn?: number): SourceLocation {
  const location: SourceLocation = { line, column };
  if (endColumn !== undefined) {
    location.endLine = line;
    location.endColumn = endColumn;
  }
  return location;
}

export function compareImports(a: ImportReference, b: ImportReference): number {
  const aLine = a.location.line ?? 0;
  const bLine = b.location.line ?? 0;
  if (aLine !== bLine) {
    return aLine - bLine;
  }
  const aCol = a.location.column ?? 0;
  const bCol = b.location.column ?? 0;
  if (aCol !== bCol) {
    return aCol - bCol;
  }
  return a.specifier.localeCompare(b.specifier);
}

export function sortImports(imports: ImportReference[]): ImportReference[] {
  return [...imports].sort(compareImports);
}

/**
 * Strip line comments and track whether we are inside a block comment.
 * Returns content with comments replaced by spaces (preserving line/column).
 */
export function blankOutComments(
  content: string,
  options?: { lineComment?: string; blockComments?: boolean },
): string {
  const lineComment = options?.lineComment ?? "//";
  const blockComments = options?.blockComments ?? true;
  // UTF-16 code units keep indices aligned with String.startsWith(offset).
  const chars = content.split("");
  let i = 0;
  let inBlock = false;
  let inLine = false;
  let inString: '"' | "'" | "`" | null = null;

  while (i < chars.length) {
    const ch = chars[i] ?? "";
    const next = chars[i + 1] ?? "";

    if (inLine) {
      if (ch === "\n") {
        inLine = false;
      } else {
        chars[i] = " ";
      }
      i += 1;
      continue;
    }

    if (inBlock) {
      if (ch === "*" && next === "/") {
        chars[i] = " ";
        chars[i + 1] = " ";
        i += 2;
        inBlock = false;
        continue;
      }
      if (ch !== "\n") {
        chars[i] = " ";
      }
      i += 1;
      continue;
    }

    if (inString !== null) {
      if (ch === "\\" && inString !== "`") {
        i += 2;
        continue;
      }
      if (ch === inString) {
        inString = null;
      }
      i += 1;
      continue;
    }

    if (ch === '"' || ch === "'" || ch === "`") {
      inString = ch;
      i += 1;
      continue;
    }

    if (blockComments && ch === "/" && next === "*") {
      chars[i] = " ";
      chars[i + 1] = " ";
      i += 2;
      inBlock = true;
      continue;
    }

    if (lineComment.length > 0 && content.startsWith(lineComment, i)) {
      for (let j = 0; j < lineComment.length; j += 1) {
        chars[i + j] = " ";
      }
      i += lineComment.length;
      inLine = true;
      continue;
    }

    i += 1;
  }

  return chars.join("");
}
