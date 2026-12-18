import path from "node:path";
import type { ImportReference } from "../types.js";
import { locationAt, sortImports } from "../shared/import-utils.js";
import { joinUnderDir } from "../shared/package-path.js";

export interface RustExtractedImport {
  reference: ImportReference;
  /** When set, analyzer should pick the first path that exists in the snapshot. */
  resolveCandidates?: string[];
}

interface LineColumn {
  line: number;
  column: number;
}

/**
 * Map a byte offset into 1-based line/column using original source newlines.
 */
export function offsetToLineColumn(content: string, offset: number): LineColumn {
  let line = 1;
  let column = 1;
  const limit = Math.min(offset, content.length);
  for (let i = 0; i < limit; i += 1) {
    if (content[i] === "\n") {
      line += 1;
      column = 1;
    } else {
      column += 1;
    }
  }
  return { line, column };
}

/**
 * Directory that owns child modules for a Rust source file.
 * `foo/mod.rs` -> `foo/`; `foo.rs` -> `foo/` (directory module); otherwise the file's dir.
 */
export function rustModuleDirectory(filePath: string): string {
  const normalized = filePath.replaceAll("\\", "/");
  const base = path.posix.basename(normalized);
  const dir = path.posix.dirname(normalized);
  if (base === "mod.rs" || base === "lib.rs" || base === "main.rs") {
    return dir === "." ? "" : dir;
  }
  if (base.endsWith(".rs")) {
    const stem = base.slice(0, -3);
    return dir === "." ? stem : path.posix.join(dir, stem);
  }
  return dir === "." ? "" : dir;
}

/**
 * Candidate paths for `mod name;` relative to the declaring file.
 */
export function rustModCandidates(filePath: string, modName: string, pathAttr?: string): string[] {
  const dir = rustModuleDirectory(filePath);
  if (pathAttr !== undefined && pathAttr.length > 0) {
    const joined = joinUnderDir(dir === "" ? "." : dir, pathAttr.replaceAll("\\", "/"));
    return joined === undefined ? [] : [joined];
  }
  const asFile = joinUnderDir(dir === "" ? "." : dir, `${modName}.rs`);
  const asMod = joinUnderDir(dir === "" ? "." : dir, `${modName}/mod.rs`);
  return [asFile, asMod].filter((candidate): candidate is string => candidate !== undefined);
}

function isIdentStart(ch: string): boolean {
  return /[A-Za-z_]/.test(ch);
}

function isIdentContinue(ch: string): boolean {
  return /[A-Za-z0-9_]/.test(ch);
}

/**
 * Blank comments and string/char literals while preserving newlines and length.
 * Handles line comments, block comments, normal/byte/raw string and char literals.
 */
export function blankRustTrivia(content: string): string {
  // Iterate UTF-16 code units so indices stay aligned with String slice/indexOf.
  const chars = content.split("");
  let i = 0;

  const blankRange = (from: number, to: number): void => {
    for (let j = from; j < to; j += 1) {
      if (chars[j] !== "\n") {
        chars[j] = " ";
      }
    }
  };

  while (i < chars.length) {
    const ch = chars[i] ?? "";
    const next = chars[i + 1] ?? "";

    if (ch === "/" && next === "/") {
      const start = i;
      i += 2;
      while (i < chars.length && chars[i] !== "\n") {
        i += 1;
      }
      blankRange(start, i);
      continue;
    }

    if (ch === "/" && next === "*") {
      const start = i;
      i += 2;
      while (i < chars.length) {
        if (chars[i] === "*" && chars[i + 1] === "/") {
          i += 2;
          break;
        }
        i += 1;
      }
      blankRange(start, i);
      continue;
    }

    // Raw strings: r#"..."#, br#"..."#, cr#"..."#
    const rawMatch = content.slice(i).match(/^[bc]?r(#*)"/);
    if (rawMatch !== null) {
      const hashes = rawMatch[1] ?? "";
      const start = i;
      i += rawMatch[0].length;
      const closer = `"${hashes}`;
      const closeAt = content.indexOf(closer, i);
      if (closeAt < 0) {
        blankRange(start, chars.length);
        break;
      }
      i = closeAt + closer.length;
      blankRange(start, i);
      continue;
    }

    if (ch === "b" && (next === "'" || next === '"')) {
      // fall through to string/char with leading b
      i += 1;
      continue;
    }

    if (ch === '"' || ch === "'") {
      const quote = ch;
      const start = i;
      i += 1;
      while (i < chars.length) {
        const c = chars[i] ?? "";
        if (c === "\\") {
          i += 2;
          continue;
        }
        if (c === quote) {
          i += 1;
          break;
        }
        if (c === "\n" && quote === "'") {
          break;
        }
        i += 1;
      }
      blankRange(start, i);
      continue;
    }

    i += 1;
  }

  return chars.join("");
}

function skipWs(content: string, index: number): number {
  let i = index;
  while (i < content.length && /\s/.test(content[i] ?? "")) {
    i += 1;
  }
  return i;
}

function readIdent(content: string, index: number): { ident: string; next: number } | undefined {
  if (index >= content.length || !isIdentStart(content[index] ?? "")) {
    return undefined;
  }
  let i = index + 1;
  while (i < content.length && isIdentContinue(content[i] ?? "")) {
    i += 1;
  }
  return { ident: content.slice(index, i), next: i };
}

function keywordAt(content: string, index: number, keyword: string): boolean {
  if (!content.startsWith(keyword, index)) {
    return false;
  }
  const after = content[index + keyword.length] ?? "";
  return after.length === 0 || !isIdentContinue(after);
}

/**
 * Expand a `use` tree (possibly braced) into fully qualified path strings.
 */
export function expandUseTree(tree: string): string[] {
  const trimmed = tree.trim();
  if (trimmed.length === 0) {
    return [];
  }

  const brace = trimmed.indexOf("{");
  if (brace < 0) {
    const withoutAs = trimmed.replace(/\s+as\s+\w+\s*$/, "").trim();
    return withoutAs.length > 0 ? [withoutAs.replace(/\s+/g, "")] : [];
  }

  const prefix = trimmed.slice(0, brace).replace(/::$/, "").trim();
  let depth = 0;
  let bodyStart = -1;
  let bodyEnd = -1;
  for (let i = brace; i < trimmed.length; i += 1) {
    const ch = trimmed[i];
    if (ch === "{") {
      if (depth === 0) {
        bodyStart = i + 1;
      }
      depth += 1;
    } else if (ch === "}") {
      depth -= 1;
      if (depth === 0) {
        bodyEnd = i;
        break;
      }
    }
  }
  if (bodyStart < 0 || bodyEnd < 0) {
    return prefix.length > 0 ? [prefix.replace(/\s+/g, "")] : [];
  }

  const body = trimmed.slice(bodyStart, bodyEnd);
  const parts: string[] = [];
  let current = "";
  let partDepth = 0;
  for (let i = 0; i < body.length; i += 1) {
    const ch = body[i] ?? "";
    if (ch === "{") {
      partDepth += 1;
      current += ch;
      continue;
    }
    if (ch === "}") {
      partDepth -= 1;
      current += ch;
      continue;
    }
    if (ch === "," && partDepth === 0) {
      const piece = current.trim();
      if (piece.length > 0) {
        parts.push(piece);
      }
      current = "";
      continue;
    }
    current += ch;
  }
  const last = current.trim();
  if (last.length > 0) {
    parts.push(last);
  }

  const results: string[] = [];
  for (const part of parts) {
    const nested = expandUseTree(part);
    for (const leaf of nested) {
      if (leaf === "self") {
        if (prefix.length > 0) {
          results.push(prefix.replace(/\s+/g, ""));
        }
        continue;
      }
      if (prefix.length === 0) {
        results.push(leaf);
      } else {
        results.push(`${prefix.replace(/\s+/g, "")}::${leaf}`);
      }
    }
  }
  return results;
}

function precedingAttributes(
  cleaned: string,
  original: string,
  index: number,
): { attrs: string[]; pathAttr?: string; hasCfg: boolean } {
  // Walk backward over whitespace to collect contiguous #[...] attributes.
  // Structure comes from cleaned source; string literals are read from original
  // (blanking preserves offsets but clears quoted path values).
  let i = index;
  const attrs: string[] = [];
  let pathAttr: string | undefined;
  let hasCfg = false;

  while (true) {
    let j = i - 1;
    while (j >= 0 && /\s/.test(cleaned[j] ?? "")) {
      j -= 1;
    }
    if (j < 0 || cleaned[j] !== "]") {
      break;
    }
    // Find matching '[' for this attribute.
    let depth = 0;
    let start = -1;
    for (let k = j; k >= 0; k -= 1) {
      const ch = cleaned[k];
      if (ch === "]") {
        depth += 1;
      } else if (ch === "[") {
        depth -= 1;
        if (depth === 0) {
          start = k;
          break;
        }
      }
    }
    if (start < 0) {
      break;
    }
    let hash = start - 1;
    while (hash >= 0 && /\s/.test(cleaned[hash] ?? "")) {
      hash -= 1;
    }
    if (hash < 0 || cleaned[hash] !== "#") {
      break;
    }
    const attrText = original.slice(hash, j + 1);
    attrs.unshift(attrText);
    const pathMatch = attrText.match(/#\[\s*path\s*=\s*"([^"]*)"\s*\]/);
    if (pathMatch !== null) {
      pathAttr = pathMatch[1];
    }
    if (/#\[\s*cfg\b/.test(attrText)) {
      hasCfg = true;
    }
    i = hash;
  }

  return { attrs, ...(pathAttr !== undefined ? { pathAttr } : {}), hasCfg };
}

function pushUse(
  out: RustExtractedImport[],
  content: string,
  specifier: string,
  offset: number,
  isReExport: boolean,
): void {
  const { line, column } = offsetToLineColumn(content, offset);
  const reference: ImportReference = {
    specifier,
    location: locationAt(line, column, column + specifier.length),
  };
  if (isReExport) {
    reference.isReExport = true;
  }
  out.push({ reference });
}

/**
 * Structured (non-regex-only) extraction of Rust `use` / `mod` / `extern crate` edges.
 * Level 1 extraction: syntax-aware paths only. Optional Cargo crate-root
 * resolution is applied afterward by RustAnalyzer when metadata is available.
 */
export function extractRustImports(content: string, filePath: string): RustExtractedImport[] {
  const cleaned = blankRustTrivia(content);
  const out: RustExtractedImport[] = [];
  let i = 0;

  while (i < cleaned.length) {
    // Skip shebang
    if (i === 0 && cleaned.startsWith("#!")) {
      while (i < cleaned.length && cleaned[i] !== "\n") {
        i += 1;
      }
      continue;
    }

    // Attributes that stand alone are handled when attached to items.
    if (cleaned[i] === "#" && cleaned[i + 1] === "[") {
      let depth = 0;
      let j = i + 1;
      while (j < cleaned.length) {
        if (cleaned[j] === "[") {
          depth += 1;
        } else if (cleaned[j] === "]") {
          depth -= 1;
          if (depth === 0) {
            j += 1;
            break;
          }
        }
        j += 1;
      }
      // Leave attributes in place for precedingAttributes; just advance past whitespace after.
      i = skipWs(cleaned, j);
      // If next is not an item keyword we care about, continue scanning from here.
      continue;
    }

    const visPub = keywordAt(cleaned, i, "pub");
    const itemStart = i;
    let cursor = i;
    if (visPub) {
      cursor = skipWs(cleaned, i + 3);
      if (cleaned.startsWith("(", cursor)) {
        // pub(crate) / pub(super) / pub(in path)
        let depth = 0;
        let j = cursor;
        while (j < cleaned.length) {
          if (cleaned[j] === "(") {
            depth += 1;
          } else if (cleaned[j] === ")") {
            depth -= 1;
            if (depth === 0) {
              j += 1;
              break;
            }
          }
          j += 1;
        }
        cursor = skipWs(cleaned, j);
      }
    }

    if (keywordAt(cleaned, cursor, "use")) {
      const attrs = precedingAttributes(cleaned, content, itemStart);
      const useStart = cursor;
      cursor = skipWs(cleaned, cursor + 3);
      const treeStart = cursor;
      let depth = 0;
      let end = cursor;
      while (end < cleaned.length) {
        const ch = cleaned[end] ?? "";
        if (ch === "{") {
          depth += 1;
        } else if (ch === "}") {
          depth -= 1;
        } else if (ch === ";" && depth === 0) {
          break;
        }
        end += 1;
      }
      const tree = cleaned.slice(treeStart, end).trim();
      if (!attrs.hasCfg) {
        const paths = expandUseTree(tree);
        const isReExport = visPub;
        for (const specifier of paths) {
          const specOffset = content.indexOf(specifier.split("::")[0] ?? specifier, useStart);
          pushUse(out, content, specifier, specOffset >= 0 ? specOffset : useStart, isReExport);
        }
      }
      i = end < cleaned.length ? end + 1 : cleaned.length;
      continue;
    }

    if (keywordAt(cleaned, cursor, "extern")) {
      const attrs = precedingAttributes(cleaned, content, itemStart);
      cursor = skipWs(cleaned, cursor + 6);
      if (keywordAt(cleaned, cursor, "crate")) {
        cursor = skipWs(cleaned, cursor + 5);
        const name = readIdent(cleaned, cursor);
        if (name !== undefined && !attrs.hasCfg) {
          const { line, column } = offsetToLineColumn(content, name.next - name.ident.length);
          out.push({
            reference: {
              specifier: name.ident,
              location: locationAt(line, column, column + name.ident.length),
            },
          });
        }
        // Advance to semicolon or brace
        while (cursor < cleaned.length && cleaned[cursor] !== ";" && cleaned[cursor] !== "{") {
          cursor += 1;
        }
        if (cleaned[cursor] === "{") {
          let depth = 0;
          while (cursor < cleaned.length) {
            if (cleaned[cursor] === "{") {
              depth += 1;
            } else if (cleaned[cursor] === "}") {
              depth -= 1;
              if (depth === 0) {
                cursor += 1;
                break;
              }
            }
            cursor += 1;
          }
        } else if (cleaned[cursor] === ";") {
          cursor += 1;
        }
        i = cursor;
        continue;
      }
    }

    if (keywordAt(cleaned, cursor, "mod")) {
      const attrs = precedingAttributes(cleaned, content, itemStart);
      const modKw = cursor;
      cursor = skipWs(cleaned, cursor + 3);
      const name = readIdent(cleaned, cursor);
      if (name === undefined) {
        i = cursor + 1;
        continue;
      }
      cursor = skipWs(cleaned, name.next);
      if (cleaned[cursor] === ";") {
        if (!attrs.hasCfg) {
          const candidates = rustModCandidates(filePath, name.ident, attrs.pathAttr);
          const { line, column } = offsetToLineColumn(content, modKw);
          const reference: ImportReference = {
            specifier: name.ident,
            location: locationAt(line, column, column + 3 + (cursor - modKw - 3)),
          };
          // Point location at the module name.
          const namePos = offsetToLineColumn(content, name.next - name.ident.length);
          reference.location = locationAt(
            namePos.line,
            namePos.column,
            namePos.column + name.ident.length,
          );
          out.push({
            reference,
            resolveCandidates: candidates,
          });
        }
        i = cursor + 1;
        continue;
      }
      if (cleaned[cursor] === "{") {
        // Inline module: no file edge; keep scanning inside for nested use/mod.
        i = cursor + 1;
        continue;
      }
      i = cursor + 1;
      continue;
    }

    i += 1;
  }

  return sortRustExtracted(out);
}

function sortRustExtracted(items: RustExtractedImport[]): RustExtractedImport[] {
  const sortedRefs = sortImports(items.map((item) => item.reference));
  const byRef = new Map(items.map((item) => [item.reference, item]));
  return sortedRefs
    .map((ref) => byRef.get(ref))
    .filter((item): item is RustExtractedImport => item !== undefined);
}
