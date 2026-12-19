import { createWorkingTreeContentProvider } from "../../git/content.js";
import { CSHARP_EXTENSIONS } from "../detect-language.js";
import { analyzeTextSourceFile } from "../shared/analyze-text-source.js";
import { firstExistingPath } from "../shared/existing-path.js";
import type { AnalysisResult, AnalyzeRequest, LanguageAnalyzer } from "../types.js";
import { csharpUsingCandidates, extractCsharpImports } from "./extract.js";

function hasCsharpExtension(filePath: string): boolean {
  const lower = filePath.toLowerCase().replaceAll("\\", "/");
  return CSHARP_EXTENSIONS.some((ext) => lower.endsWith(ext));
}

/**
 * C# analyzer that prefers the first source-root candidate present in the snapshot.
 */
export class CsharpAnalyzer implements LanguageAnalyzer {
  readonly id = "csharp";
  readonly extensions = CSHARP_EXTENSIONS;

  supports(filePath: string): boolean {
    return hasCsharpExtension(filePath);
  }

  async analyze(request: AnalyzeRequest): Promise<AnalysisResult> {
    const content = request.content ?? createWorkingTreeContentProvider(request.repositoryRoot);
    const files = [];
    for (const filePath of request.filePaths) {
      if (!this.supports(filePath)) {
        continue;
      }
      const analyzed = await analyzeTextSourceFile({
        repositoryRoot: request.repositoryRoot,
        filePath,
        languageId: this.id,
        extractImports: extractCsharpImports,
        content,
      });
      for (const reference of analyzed.imports) {
        const existing = await firstExistingPath(
          content,
          csharpUsingCandidates(reference.specifier),
        );
        if (existing !== undefined) {
          reference.resolvedPath = existing;
        }
      }
      files.push(analyzed);
    }
    files.sort((a, b) => a.filePath.localeCompare(b.filePath));
    return { files };
  }
}

export const csharpAnalyzer = new CsharpAnalyzer();
