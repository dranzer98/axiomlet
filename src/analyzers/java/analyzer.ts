import { createWorkingTreeContentProvider } from "../../git/content.js";
import { JAVA_EXTENSIONS } from "../detect-language.js";
import { analyzeTextSourceFile } from "../shared/analyze-text-source.js";
import { firstExistingPath } from "../shared/existing-path.js";
import type { AnalysisResult, AnalyzeRequest, LanguageAnalyzer } from "../types.js";
import { extractJavaImports, javaImportCandidates } from "./extract.js";

function hasJavaExtension(filePath: string): boolean {
  const lower = filePath.toLowerCase().replaceAll("\\", "/");
  return JAVA_EXTENSIONS.some((ext) => lower.endsWith(ext));
}

/**
 * Java analyzer that prefers the first source-root candidate present in the snapshot.
 */
export class JavaAnalyzer implements LanguageAnalyzer {
  readonly id = "java";
  readonly extensions = JAVA_EXTENSIONS;

  supports(filePath: string): boolean {
    return hasJavaExtension(filePath);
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
        extractImports: extractJavaImports,
        content,
      });
      for (const reference of analyzed.imports) {
        const specifier = reference.specifier.endsWith(".*")
          ? reference.specifier.slice(0, -2)
          : reference.specifier;
        const existing = await firstExistingPath(
          content,
          javaImportCandidates(specifier, reference.specifier.endsWith(".*")),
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

export const javaAnalyzer = new JavaAnalyzer();
