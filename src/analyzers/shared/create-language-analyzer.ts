import type {
  AnalyzeRequest,
  AnalysisResult,
  AnalyzedFile,
  ImportReference,
  LanguageAnalyzer,
} from "../types.js";
import { analyzeTextSourceFile } from "./analyze-text-source.js";

export interface CreateLanguageAnalyzerOptions {
  id: string;
  extensions: readonly string[];
  extractImports: (content: string, filePath: string) => ImportReference[];
}

function hasExtension(filePath: string, extensions: readonly string[]): boolean {
  const lower = filePath.toLowerCase().replaceAll("\\", "/");
  return extensions.some((ext) => lower.endsWith(ext));
}

/**
 * Build a LanguageAnalyzer from an id, extension list, and import extractor.
 * Keeps text-based language analyzers modular without duplicating I/O boilerplate.
 */
export function createLanguageAnalyzer(options: CreateLanguageAnalyzerOptions): LanguageAnalyzer {
  const { id, extensions, extractImports } = options;

  return {
    id,
    extensions,
    supports(filePath: string): boolean {
      return hasExtension(filePath, extensions);
    },
    async analyze(request: AnalyzeRequest): Promise<AnalysisResult> {
      const files: AnalyzedFile[] = [];
      for (const filePath of request.filePaths) {
        if (!hasExtension(filePath, extensions)) {
          continue;
        }
        files.push(
          await analyzeTextSourceFile({
            repositoryRoot: request.repositoryRoot,
            filePath,
            languageId: id,
            extractImports,
            ...(request.content !== undefined ? { content: request.content } : {}),
          }),
        );
      }
      files.sort((a, b) => a.filePath.localeCompare(b.filePath));
      return { files };
    },
  };
}
