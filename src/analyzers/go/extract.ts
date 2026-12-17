import type { ImportReference } from "../types.js";
import { blankOutComments, locationAt, sortImports } from "../shared/import-utils.js";
import { resolveRelativeModule } from "../shared/package-path.js";

/**
 * Extract Go import paths from single-line and parenthesized import blocks.
 */
export function extractGoImports(content: string, filePath: string): ImportReference[] {
  const cleaned = blankOutComments(content, { lineComment: "//", blockComments: true });
  const imports: ImportReference[] = [];
  const lines = cleaned.split(/\r?\n/);
  let i = 0;

  while (i < lines.length) {
    const line = lines[i] ?? "";
    const lineNumber = i + 1;
    const trimmed = line.trim();

    const single = trimmed.match(/^import\s+(?:\w+\s+)?"([^"]+)"/);
    if (single !== null) {
      const specifier = single[1] ?? "";
      const column = line.indexOf(`"${specifier}"`) + 2;
      pushGoImport(imports, filePath, specifier, lineNumber, Math.max(1, column));
      i += 1;
      continue;
    }

    if (/^import\s*\(/.test(trimmed) || trimmed === "import (") {
      i += 1;
      while (i < lines.length) {
        const blockLine = lines[i] ?? "";
        const blockNumber = i + 1;
        if (blockLine.includes(")")) {
          break;
        }
        const entry = blockLine.match(/(?:\w+\s+)?"([^"]+)"/);
        if (entry !== null) {
          const specifier = entry[1] ?? "";
          const column = blockLine.indexOf(`"${specifier}"`) + 2;
          pushGoImport(imports, filePath, specifier, blockNumber, Math.max(1, column));
        }
        i += 1;
      }
      i += 1;
      continue;
    }

    i += 1;
  }

  return sortImports(imports);
}

function pushGoImport(
  imports: ImportReference[],
  filePath: string,
  specifier: string,
  line: number,
  column: number,
): void {
  const reference: ImportReference = {
    specifier,
    location: locationAt(line, column, column + specifier.length),
  };
  const resolved = resolveRelativeModule(filePath, specifier);
  if (resolved !== undefined) {
    reference.resolvedPath = resolved;
  }
  imports.push(reference);
}
