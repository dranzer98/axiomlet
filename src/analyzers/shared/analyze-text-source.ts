import { readFile } from "node:fs/promises";
import path from "node:path";
import type { AnalyzedFile, AnalyzerDiagnostic, ImportReference } from "../types.js";

export interface AnalyzeTextSourceOptions {
  repositoryRoot: string;
  /** Repository-relative path. */
  filePath: string;
  languageId: string;
  extractImports: (content: string, filePath: string) => ImportReference[];
}

/**
 * Read a source file and extract imports via a language-specific callback.
 * Read/analysis failures become diagnostics, never silent success.
 */
export async function analyzeTextSourceFile(
  options: AnalyzeTextSourceOptions,
): Promise<AnalyzedFile> {
  const absolutePath = path.resolve(options.repositoryRoot, options.filePath);
  let content: string;
  try {
    content = await readFile(absolutePath, "utf8");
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
    return {
      filePath: options.filePath,
      languageId: options.languageId,
      imports: options.extractImports(content, options.filePath),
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
