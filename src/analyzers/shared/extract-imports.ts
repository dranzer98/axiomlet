import path from "node:path";
import ts from "typescript";
import type { SourceLocation } from "../../core/types.js";
import type { ImportReference } from "../types.js";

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

/**
 * Normalize a relative import specifier to a repository-relative path.
 * Bare package names are left unresolved.
 */
export function resolveRelativeImport(filePath: string, specifier: string): string | undefined {
  if (!(specifier.startsWith("./") || specifier.startsWith("../"))) {
    return undefined;
  }
  const fileDir = path.posix.dirname(filePath.replaceAll("\\", "/"));
  let resolved = path.posix.normalize(path.posix.join(fileDir, specifier));
  if (resolved.startsWith("../") || resolved === "..") {
    return undefined;
  }
  if (resolved.startsWith("./")) {
    resolved = resolved.slice(2);
  }
  return resolved;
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

function pushImport(
  imports: ImportReference[],
  filePath: string,
  specifier: string,
  location: SourceLocation,
  isTypeOnly?: boolean,
): void {
  const resolvedPath = resolveRelativeImport(filePath, specifier);
  const reference: ImportReference = {
    specifier,
    location,
  };
  if (resolvedPath !== undefined) {
    reference.resolvedPath = resolvedPath;
  }
  if (isTypeOnly === true) {
    reference.isTypeOnly = true;
  }
  imports.push(reference);
}

function isRequireIdentifier(expression: ts.Expression): boolean {
  return ts.isIdentifier(expression) && expression.text === "require";
}

/**
 * Extract static import/require references from a TypeScript SourceFile.
 * Does not execute source code.
 */
export function extractImportsFromSourceFile(
  sourceFile: ts.SourceFile,
  filePath: string,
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
          node.importClause?.isTypeOnly === true,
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
          node.isTypeOnly,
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
          pushImport(imports, filePath, specifier, locationFromNode(sourceFile, arg ?? node));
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
