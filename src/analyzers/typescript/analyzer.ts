import { TYPESCRIPT_EXTENSIONS } from "../detect-language.js";
import { analyzeSourceFile } from "../shared/analyze-source.js";
import type { AnalyzeRequest, AnalysisResult, AnalyzedFile, LanguageAnalyzer } from "../types.js";

function hasTypeScriptExtension(filePath: string): boolean {
  const lower = filePath.toLowerCase().replaceAll("\\", "/");
  return TYPESCRIPT_EXTENSIONS.some((ext) => lower.endsWith(ext));
}

/**
 * TypeScript / TSX analyzer. Extracts imports via the TypeScript compiler API.
 */
export class TypeScriptAnalyzer implements LanguageAnalyzer {
  readonly id = "typescript";
  readonly extensions = TYPESCRIPT_EXTENSIONS;

  supports(filePath: string): boolean {
    return hasTypeScriptExtension(filePath);
  }

  async analyze(request: AnalyzeRequest): Promise<AnalysisResult> {
    const files: AnalyzedFile[] = [];
    for (const filePath of request.filePaths) {
      if (!this.supports(filePath)) {
        continue;
      }
      const analyzeOptions = {
        repositoryRoot: request.repositoryRoot,
        filePath,
        languageId: this.id,
        ...(request.pathResolver !== undefined ? { pathResolver: request.pathResolver } : {}),
        ...(request.content !== undefined ? { content: request.content } : {}),
      };
      files.push(await analyzeSourceFile(analyzeOptions));
    }
    files.sort((a, b) => a.filePath.localeCompare(b.filePath));
    return { files };
  }
}

export const typescriptAnalyzer = new TypeScriptAnalyzer();
