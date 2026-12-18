import { readFile } from "node:fs/promises";
import path from "node:path";
import ts from "typescript";
import type { Finding, Rule, RuleContext } from "../core/types.js";
import { scriptKindForPath } from "../analyzers/shared/extract-imports.js";
import { matchAnyGlob } from "../shared/glob.js";
import { assertBoolean, assertPlainObject, assertStringArray, isPlainObject } from "./helpers.js";
import { listFilesMatchingGlobs } from "../shared/repo-files.js";

export interface ApiDocumentationSurface {
  /** Globs for public API source files (TypeScript / JavaScript). */
  sources: string[];
  /** Globs for documentation files that must mention exported symbols. */
  docs: string[];
  /** Symbol names to skip (for example `default`). */
  ignore: string[];
  /** When true (default), skip `export type` / `export interface` symbols. */
  ignoreTypeOnly: boolean;
  /**
   * When true (default), a source change also requires at least one matching docs
   * path in the same change set (path coupling on top of symbol checks).
   */
  requireDocsInChangeSet: boolean;
}

export interface ApiDocumentationOptions {
  surfaces: ApiDocumentationSurface[];
}

function isActiveChange(kind: string): boolean {
  return kind === "added" || kind === "modified" || kind === "renamed";
}

function pushName(names: Set<string>, name: string, ignore: ReadonlySet<string>): void {
  if (name.length === 0 || ignore.has(name)) {
    return;
  }
  names.add(name);
}

function isTypeOnlyExportDeclaration(node: ts.ExportDeclaration): boolean {
  return node.isTypeOnly === true;
}

/**
 * Extract exported binding names from a TypeScript/JavaScript source file.
 * Does not follow `export * from` (names unknown without graph walk).
 */
export function extractExportedSymbolNames(
  content: string,
  filePath: string,
  options: { ignoreTypeOnly?: boolean; ignore?: readonly string[] } = {},
): string[] {
  const ignore = new Set(options.ignore ?? []);
  const ignoreTypeOnly = options.ignoreTypeOnly !== false;
  const sourceFile = ts.createSourceFile(
    filePath,
    content,
    ts.ScriptTarget.Latest,
    true,
    scriptKindForPath(filePath),
  );
  const names = new Set<string>();

  for (const statement of sourceFile.statements) {
    if (ts.isExportAssignment(statement) && statement.isExportEquals !== true) {
      pushName(names, "default", ignore);
      continue;
    }

    if (ts.isExportDeclaration(statement)) {
      if (ignoreTypeOnly && isTypeOnlyExportDeclaration(statement)) {
        continue;
      }
      if (statement.exportClause !== undefined && ts.isNamedExports(statement.exportClause)) {
        for (const element of statement.exportClause.elements) {
          if (ignoreTypeOnly && element.isTypeOnly) {
            continue;
          }
          pushName(names, element.name.text, ignore);
        }
      }
      continue;
    }

    const modifiers = ts.canHaveModifiers(statement) ? ts.getModifiers(statement) : undefined;
    const isExported = modifiers?.some((mod) => mod.kind === ts.SyntaxKind.ExportKeyword) === true;
    if (!isExported) {
      continue;
    }
    const hasDefault = modifiers?.some((mod) => mod.kind === ts.SyntaxKind.DefaultKeyword) === true;

    if (ts.isFunctionDeclaration(statement) || ts.isClassDeclaration(statement)) {
      if (hasDefault) {
        pushName(names, "default", ignore);
      } else if (statement.name !== undefined) {
        pushName(names, statement.name.text, ignore);
      }
      continue;
    }

    if (ts.isVariableStatement(statement)) {
      for (const declaration of statement.declarationList.declarations) {
        collectBindingNames(declaration.name, names, ignore);
      }
      continue;
    }

    if (ts.isEnumDeclaration(statement) || ts.isModuleDeclaration(statement)) {
      if (statement.name.kind === ts.SyntaxKind.Identifier) {
        pushName(names, statement.name.text, ignore);
      }
      continue;
    }

    if (ts.isTypeAliasDeclaration(statement) || ts.isInterfaceDeclaration(statement)) {
      if (ignoreTypeOnly) {
        continue;
      }
      pushName(names, statement.name.text, ignore);
      continue;
    }
  }

  return [...names].sort((a, b) => a.localeCompare(b));
}

function collectBindingNames(
  name: ts.BindingName,
  names: Set<string>,
  ignore: ReadonlySet<string>,
): void {
  if (ts.isIdentifier(name)) {
    pushName(names, name.text, ignore);
    return;
  }
  if (ts.isArrayBindingPattern(name) || ts.isObjectBindingPattern(name)) {
    for (const element of name.elements) {
      if (ts.isOmittedExpression(element)) {
        continue;
      }
      if (ts.isBindingElement(element)) {
        collectBindingNames(element.name, names, ignore);
      }
    }
  }
}

/**
 * True when `symbol` appears in `text` as a whole identifier-like token.
 */
export function docsMentionSymbol(text: string, symbol: string): boolean {
  if (symbol.length === 0) {
    return false;
  }
  const escaped = symbol.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const pattern = new RegExp(`(^|[^A-Za-z0-9_$])${escaped}([^A-Za-z0-9_$]|$)`);
  return pattern.test(text);
}

function parseSurface(
  entry: Record<string, unknown>,
  ruleId: string,
  index: number,
): ApiDocumentationSurface {
  for (const key of Object.keys(entry)) {
    if (
      key !== "sources" &&
      key !== "docs" &&
      key !== "ignore" &&
      key !== "ignoreTypeOnly" &&
      key !== "requireDocsInChangeSet"
    ) {
      throw new Error(
        `Rule "${ruleId}" options.surfaces[${index}] has unknown key "${key}". Allowed: sources, docs, ignore, ignoreTypeOnly, requireDocsInChangeSet.`,
      );
    }
  }
  assertStringArray(entry["sources"], ruleId, `surfaces[${index}].sources`);
  if ((entry["sources"] as string[]).length === 0) {
    throw new Error(
      `Rule "${ruleId}" options.surfaces[${index}].sources must be a non-empty array.`,
    );
  }
  assertStringArray(entry["docs"], ruleId, `surfaces[${index}].docs`);
  if ((entry["docs"] as string[]).length === 0) {
    throw new Error(`Rule "${ruleId}" options.surfaces[${index}].docs must be a non-empty array.`);
  }

  let ignore: string[] = [];
  if ("ignore" in entry) {
    assertStringArray(entry["ignore"], ruleId, `surfaces[${index}].ignore`);
    ignore = [...(entry["ignore"] as string[])];
  }

  let ignoreTypeOnly = true;
  if ("ignoreTypeOnly" in entry) {
    assertBoolean(entry["ignoreTypeOnly"], ruleId, `surfaces[${index}].ignoreTypeOnly`);
    ignoreTypeOnly = entry["ignoreTypeOnly"] as boolean;
  }

  let requireDocsInChangeSet = true;
  if ("requireDocsInChangeSet" in entry) {
    assertBoolean(
      entry["requireDocsInChangeSet"],
      ruleId,
      `surfaces[${index}].requireDocsInChangeSet`,
    );
    requireDocsInChangeSet = entry["requireDocsInChangeSet"] as boolean;
  }

  return {
    sources: [...(entry["sources"] as string[])],
    docs: [...(entry["docs"] as string[])],
    ignore,
    ignoreTypeOnly,
    requireDocsInChangeSet,
  };
}

export const apiDocumentationRule: Rule = {
  id: "api-documentation",
  description:
    "Require public API export symbols from changed sources to be mentioned in configured docs.",
  defaultSeverity: "error",

  validateOptions(options: unknown): ApiDocumentationOptions {
    const raw = assertPlainObject(options, this.id);
    for (const key of Object.keys(raw)) {
      if (key !== "surfaces") {
        throw new Error(
          `Rule "${this.id}" has unknown option "${key}". Allowed options: surfaces.`,
        );
      }
    }
    if (!("surfaces" in raw)) {
      throw new Error(
        `Rule "${this.id}" requires options.surfaces (array of sources/docs entries).`,
      );
    }
    const surfacesRaw = raw["surfaces"];
    if (!Array.isArray(surfacesRaw) || surfacesRaw.length === 0) {
      throw new Error(`Rule "${this.id}" options.surfaces must be a non-empty array.`);
    }

    const surfaces: ApiDocumentationSurface[] = [];
    for (let i = 0; i < surfacesRaw.length; i += 1) {
      const entry = surfacesRaw[i];
      if (!isPlainObject(entry)) {
        throw new Error(`Rule "${this.id}" options.surfaces[${i}] must be a mapping.`);
      }
      surfaces.push(parseSurface(entry, this.id, i));
    }
    return { surfaces };
  },

  async evaluate(context: RuleContext): Promise<Finding[]> {
    const options = context.options as ApiDocumentationOptions;
    const findings: Finding[] = [];

    const activePaths = context.changeSet.files
      .filter((file) => isActiveChange(file.kind))
      .map((file) => file.path.replaceAll("\\", "/"))
      .sort((a, b) => a.localeCompare(b));

    for (let i = 0; i < options.surfaces.length; i += 1) {
      const surface = options.surfaces[i]!;
      const changedSources = activePaths.filter((filePath) =>
        matchAnyGlob(surface.sources, filePath),
      );
      if (changedSources.length === 0) {
        continue;
      }

      if (surface.requireDocsInChangeSet) {
        const docsInChangeSet = activePaths.some((filePath) =>
          matchAnyGlob(surface.docs, filePath),
        );
        if (!docsInChangeSet) {
          findings.push({
            ruleId: this.id,
            severity: context.severity,
            filePath: changedSources[0]!,
            message: `Changed API sources for surfaces[${i}] require a documentation update (${surface.docs.join(", ")}) in the same change set.`,
            suggestion:
              "Update matching docs in the change set, or adjust api-documentation surfaces.",
          });
        }
      }

      const docPaths = await listFilesMatchingGlobs(context.repositoryRoot, surface.docs);
      if (docPaths.length === 0) {
        findings.push({
          ruleId: this.id,
          severity: context.severity,
          filePath: changedSources[0]!,
          message: `api-documentation surfaces[${i}] has no on-disk docs matching ${surface.docs.join(", ")}.`,
          suggestion: "Add documentation files or adjust the docs globs.",
        });
        continue;
      }

      const docTexts: string[] = [];
      for (const docPath of docPaths) {
        try {
          docTexts.push(await readFile(path.resolve(context.repositoryRoot, docPath), "utf8"));
        } catch {
          // skip unreadable docs; missing files are already filtered by list
        }
      }
      const combinedDocs = docTexts.join("\n");

      for (const sourcePath of changedSources) {
        const absolute = path.resolve(context.repositoryRoot, sourcePath);
        let content: string;
        try {
          content = await readFile(absolute, "utf8");
        } catch {
          continue;
        }
        const symbols = extractExportedSymbolNames(content, sourcePath, {
          ignoreTypeOnly: surface.ignoreTypeOnly,
          ignore: surface.ignore,
        });
        for (const symbol of symbols) {
          if (!docsMentionSymbol(combinedDocs, symbol)) {
            findings.push({
              ruleId: this.id,
              severity: context.severity,
              filePath: sourcePath,
              message: `Exported API symbol "${symbol}" from "${sourcePath}" is not mentioned in documentation (${surface.docs.join(", ")}).`,
              suggestion: `Document ${symbol} in a matching docs file, add it to surfaces[${i}].ignore, or adjust sources/docs globs.`,
            });
          }
        }
      }
    }

    return findings;
  },
};
