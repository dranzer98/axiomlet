import ts from "typescript";
import type { SourceLocation } from "../../core/types.js";
import type { ImportReference } from "../types.js";
import type { PathResolver } from "./tsconfig-paths.js";
import { resolveImportPath } from "./resolve-import.js";

export { resolveRelativeImport, resolveImportPath } from "./resolve-import.js";

function locationFromNode(sourceFile: ts.SourceFile, node: ts.Node): SourceLocation {
  const start = sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile));
  const end = sourceFile.getLineAndCharacterOfPosition(node.getEnd());
  return {
    line: start.line + 1,
    column: start.character + 1,
    endLine: end.line + 1,
    endColumn: end.character + 1,
  };
}

function specifierFromLiteral(node: ts.Expression | undefined): string | undefined {
  if (node === undefined) {
    return undefined;
  }
  if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) {
    return node.text;
  }
  return undefined;
}

function compareImports(a: ImportReference, b: ImportReference): number {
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

export interface PushImportOptions {
  isTypeOnly?: boolean;
  isReExport?: boolean;
  isDynamic?: boolean;
  viaReExport?: boolean;
}

function pushImport(
  imports: ImportReference[],
  filePath: string,
  specifier: string,
  location: SourceLocation,
  pathResolver: PathResolver | undefined,
  options: PushImportOptions = {},
): void {
  const resolvedPath = resolveImportPath(filePath, specifier, pathResolver);
  const reference: ImportReference = {
    specifier,
    location,
  };
  if (resolvedPath !== undefined) {
    reference.resolvedPath = resolvedPath;
  }
  if (options.isTypeOnly === true) {
    reference.isTypeOnly = true;
  }
  if (options.isReExport === true) {
    reference.isReExport = true;
  }
  if (options.isDynamic === true) {
    reference.isDynamic = true;
  }
  if (options.viaReExport === true) {
    reference.viaReExport = true;
  }
  imports.push(reference);
}

function isRequireIdentifier(expression: ts.Expression): boolean {
  return ts.isIdentifier(expression) && expression.text === "require";
}

/**
 * True when an import declaration carries no runtime bindings
 * (`import type`, or every named binding is `type` with no default/namespace).
 */
export function isImportDeclarationTypeOnly(node: ts.ImportDeclaration): boolean {
  const clause = node.importClause;
  if (clause === undefined) {
    // Side-effect import: `import "mod"` is a runtime dependency.
    return false;
  }
  if (clause.isTypeOnly) {
    return true;
  }
  if (clause.name !== undefined) {
    // Default import is always a value binding unless the whole clause is type-only.
    return false;
  }
  const named = clause.namedBindings;
  if (named === undefined) {
    return false;
  }
  if (ts.isNamespaceImport(named)) {
    return false;
  }
  if (!ts.isNamedImports(named) || named.elements.length === 0) {
    return false;
  }
  return named.elements.every((element) => element.isTypeOnly);
}

/**
 * Extract static import/require references from a TypeScript SourceFile.
 * Does not execute source code. Only literal dynamic specifiers are recorded.
 */
export function extractImportsFromSourceFile(
  sourceFile: ts.SourceFile,
  filePath: string,
  pathResolver?: PathResolver,
): ImportReference[] {
  const imports: ImportReference[] = [];

  const visit = (node: ts.Node): void => {
    if (ts.isImportDeclaration(node)) {
      const specifier = specifierFromLiteral(node.moduleSpecifier);
      if (specifier !== undefined) {
        pushImport(
          imports,
          filePath,
          specifier,
          locationFromNode(sourceFile, node.moduleSpecifier),
          pathResolver,
          { isTypeOnly: isImportDeclarationTypeOnly(node) },
        );
      }
      return;
    }

    if (ts.isExportDeclaration(node) && node.moduleSpecifier !== undefined) {
      const specifier = specifierFromLiteral(node.moduleSpecifier);
      if (specifier !== undefined) {
        pushImport(
          imports,
          filePath,
          specifier,
          locationFromNode(sourceFile, node.moduleSpecifier),
          pathResolver,
          {
            isTypeOnly: node.isTypeOnly,
            isReExport: true,
          },
        );
      }
      return;
    }

    if (ts.isCallExpression(node) && node.arguments.length >= 1) {
      const arg = node.arguments[0];
      const specifier = specifierFromLiteral(arg);
      if (specifier !== undefined) {
        const isDynamicImport = node.expression.kind === ts.SyntaxKind.ImportKeyword;
        const isRequire =
          isRequireIdentifier(node.expression) ||
          (ts.isPropertyAccessExpression(node.expression) &&
            isRequireIdentifier(node.expression.name));

        if (isDynamicImport || isRequire) {
          pushImport(
            imports,
            filePath,
            specifier,
            locationFromNode(sourceFile, arg ?? node),
            pathResolver,
            { isDynamic: true },
          );
        }
      }
    }

    ts.forEachChild(node, visit);
  };

  visit(sourceFile);
  return imports.sort(compareImports);
}

export function scriptKindForPath(filePath: string): ts.ScriptKind {
  const lower = filePath.toLowerCase().replaceAll("\\", "/");
  if (lower.endsWith(".tsx")) {
    return ts.ScriptKind.TSX;
  }
  if (lower.endsWith(".jsx")) {
    return ts.ScriptKind.JSX;
  }
  if (lower.endsWith(".js")) {
    return ts.ScriptKind.JS;
  }
  return ts.ScriptKind.TS;
}
