import { JAVASCRIPT_EXTENSIONS } from "../detect-language.js";
import { analyzeSourceFile } from "../shared/analyze-source.js";
import type { AnalyzeRequest, AnalysisResult, AnalyzedFile, LanguageAnalyzer } from "../types.js";

function hasJavaScriptExtension(filePath: string): boolean {
  const lower = filePath.toLowerCase().replaceAll("\\", "/");
  return JAVASCRIPT_EXTENSIONS.some((ext) => lower.endsWith(ext));
}

/**
 * JavaScript / JSX analyzer. Extracts imports via the TypeScript compiler API.
 */
export class JavaScriptAnalyzer implements LanguageAnalyzer {
  readonly id = "javascript";
  readonly extensions = JAVASCRIPT_EXTENSIONS;

  supports(filePath: string): boolean {
    return hasJavaScriptExtension(filePath);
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

export const javascriptAnalyzer = new JavaScriptAnalyzer();
