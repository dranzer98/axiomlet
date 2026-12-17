import path from "node:path";
import type { ImportReference } from "../types.js";
import { locationAt, sortImports } from "../shared/import-utils.js";
import { joinUnderDir, packageSpecifierToPath } from "../shared/package-path.js";

const FROM_IMPORT_ABS = /^\s*from\s+([\w.]+)\s+import\s+/;
const IMPORT_STMT = /^\s*import\s+(.+)$/;

function stripInlineComment(line: string): string {
  let inString: '"' | "'" | null = null;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i] ?? "";
    if (inString !== null) {
      if (ch === "\\") {
        i += 1;
        continue;
      }
      if (ch === inString) {
        inString = null;
      }
      continue;
    }
    if (ch === '"' || ch === "'") {
      inString = ch;
      continue;
    }
    if (ch === "#") {
      return line.slice(0, i);
    }
  }
  return line;
}

/**
 * Resolve a Python relative import (leading dots) to a repository-relative path.
 * One leading dot stays in the file's package directory; each extra dot walks up.
 */
export function resolvePythonRelative(
  filePath: string,
  dots: string,
  module: string,
): string | undefined {
  const level = dots.length;
  if (level < 1) {
    return undefined;
  }
  let dir = path.posix.dirname(filePath.replaceAll("\\", "/"));
  for (let i = 0; i < level - 1; i += 1) {
    if (dir === "." || dir === "") {
      return undefined;
    }
    const parent = path.posix.dirname(dir);
    if (parent === dir) {
      return undefined;
    }
    dir = parent === "." ? "" : parent;
  }
  if (module.length === 0) {
    return dir === "" ? undefined : dir;
  }
  return joinUnderDir(dir === "" ? "." : dir, packageSpecifierToPath(module));
}

/**
 * Absolute Python modules stay unresolved at extract time (like bare npm packages).
 * Relative imports carry `resolvedPath`; import closure may still enrich locals later.
 */
export function resolvePythonAbsolute(_filePath: string, _module: string): string | undefined {
  return undefined;
}

function pushImport(
  imports: ImportReference[],
  specifier: string,
  line: number,
  column: number,
  resolvedPath?: string,
): void {
  const reference: ImportReference = {
    specifier,
    location: locationAt(line, column, column + specifier.length),
  };
  if (resolvedPath !== undefined) {
    reference.resolvedPath = resolvedPath;
  }
  imports.push(reference);
}

function parseImportNames(segment: string): string[] {
  return segment
    .split(",")
    .map((part) => part.trim())
    .filter((part) => part.length > 0)
    .map((part) => {
      const asIndex = part.search(/\sas\s/);
      const name = asIndex >= 0 ? part.slice(0, asIndex).trim() : part;
      return name;
    })
    .filter((name) => /^[\w.]+$/.test(name));
}

/**
 * Extract Python import / from-import statements into normalized ImportReferences.
 */
export function extractPythonImports(content: string, filePath: string): ImportReference[] {
  const imports: ImportReference[] = [];
  const lines = content.split(/\r?\n/);
  let i = 0;

  while (i < lines.length) {
    let line = stripInlineComment(lines[i] ?? "");
    const lineNumber = i + 1;

    // Join parenthesized continuations for from-import targets (names only).
    if (/^\s*from\s+.+\s+import\s*\(/.test(line) || /^\s*import\s*\(/.test(line)) {
      while (!line.includes(")") && i + 1 < lines.length) {
        i += 1;
        line += " " + stripInlineComment(lines[i] ?? "");
      }
    } else if (/\\\s*$/.test(line)) {
      while (/\\\s*$/.test(line) && i + 1 < lines.length) {
        line = line.replace(/\\\s*$/, " ");
        i += 1;
        line += stripInlineComment(lines[i] ?? "");
      }
    }

    const fromRel = line.match(/^\s*from\s+(\.+)([\w.]*)\s+import\s+/);
    if (fromRel !== null) {
      const dots = fromRel[1] ?? "";
      const module = fromRel[2] ?? "";
      const specifier = module.length > 0 ? `${dots}${module}` : dots;
      const column = (line.indexOf(dots) >= 0 ? line.indexOf(dots) : 0) + 1;
      const resolved = resolvePythonRelative(filePath, dots, module);
      pushImport(imports, specifier, lineNumber, column, resolved);
      i += 1;
      continue;
    }

    const fromAbs = line.match(FROM_IMPORT_ABS);
    if (fromAbs !== null) {
      const module = fromAbs[1] ?? "";
      const column = line.indexOf(module) + 1;
      pushImport(imports, module, lineNumber, column, resolvePythonAbsolute(filePath, module));
      i += 1;
      continue;
    }

    const importMatch = line.match(IMPORT_STMT);
    if (importMatch !== null && !line.trimStart().startsWith("import(")) {
      const names = parseImportNames(importMatch[1] ?? "");
      for (const name of names) {
        const column = line.indexOf(name) + 1;
        pushImport(
          imports,
          name,
          lineNumber,
          Math.max(1, column),
          resolvePythonAbsolute(filePath, name),
        );
      }
      i += 1;
      continue;
    }

    i += 1;
  }

  return sortImports(imports);
}
