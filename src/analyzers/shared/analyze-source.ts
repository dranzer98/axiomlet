import path from "node:path";
import ts from "typescript";
import type { FileContentProvider } from "../../git/content.js";
import { createWorkingTreeContentProvider } from "../../git/content.js";
import type { AnalyzedFile, AnalyzerDiagnostic } from "../types.js";
import type { PathResolver } from "./tsconfig-paths.js";
import { extractImportsFromSourceFile, scriptKindForPath } from "./extract-imports.js";

export interface AnalyzeSourceOptions {
  repositoryRoot: string;
  /** Repository-relative path. */
  filePath: string;
  languageId: string;
  pathResolver?: PathResolver;
  /** Snapshot-aware reader; defaults to working-tree. */
  content?: FileContentProvider;
}

/**
 * Read a source file and extract normalized import references.
 * Read/analysis failures become diagnostics, never silent success.
 */
export async function analyzeSourceFile(options: AnalyzeSourceOptions): Promise<AnalyzedFile> {
  const provider = options.content ?? createWorkingTreeContentProvider(options.repositoryRoot);
  // Keep path.resolve for absolute diagnostics only; content stays snapshot-scoped.
  void path.resolve(options.repositoryRoot, options.filePath);

  let content: string;
  try {
    const read = await provider.readText(options.filePath);
    if (!read.ok) {
      const diagnostic: AnalyzerDiagnostic = {
        message: `Failed to read file: ${read.message}`,
        severity: "error",
      };
      return {
        filePath: options.filePath,
        languageId: options.languageId,
        imports: [],
        diagnostics: [diagnostic],
      };
    }
    content = read.content;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    const diagnostic: AnalyzerDiagnostic = {
      message: `Failed to read file: ${message}`,
      severity: "error",
    };
    return {
      filePath: options.filePath,
      languageId: options.languageId,
      imports: [],
      diagnostics: [diagnostic],
    };
  }

  try {
    const sourceFile = ts.createSourceFile(
      options.filePath,
      content,
      ts.ScriptTarget.Latest,
      /* setParentNodes */ true,
      scriptKindForPath(options.filePath),
    );
    return {
      filePath: options.filePath,
      languageId: options.languageId,
      imports: extractImportsFromSourceFile(sourceFile, options.filePath, options.pathResolver),
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return {
      filePath: options.filePath,
      languageId: options.languageId,
      imports: [],
      diagnostics: [
        {
          message: `Failed to analyze file: ${message}`,
          severity: "error",
        },
      ],
    };
  }
}
