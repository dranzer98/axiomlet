import type { AnalyzerRegistry } from "./registry.js";
import type { AnalysisResult, AnalyzedFile, AnalyzeRequest } from "./types.js";

/**
 * Analyze repository-relative paths using the first matching registered analyzer.
 * Paths with no analyzer are skipped (language detection / routing only).
 */
export async function analyzePaths(
  registry: AnalyzerRegistry,
  request: AnalyzeRequest,
): Promise<AnalysisResult> {
  const byAnalyzer = new Map<string, string[]>();

  for (const filePath of request.filePaths) {
    const analyzer = registry.forFile(filePath);
    if (analyzer === undefined) {
      continue;
    }
    const existing = byAnalyzer.get(analyzer.id);
    if (existing === undefined) {
      byAnalyzer.set(analyzer.id, [filePath]);
    } else {
      existing.push(filePath);
    }
  }

  const files: AnalyzedFile[] = [];
  const analyzerIds = [...byAnalyzer.keys()].sort((a, b) => a.localeCompare(b));
  for (const analyzerId of analyzerIds) {
    const analyzer = registry.get(analyzerId);
    const filePaths = byAnalyzer.get(analyzerId);
    if (analyzer === undefined || filePaths === undefined) {
      continue;
    }
    const analyzeRequest: AnalyzeRequest = {
      repositoryRoot: request.repositoryRoot,
      filePaths,
    };
    if (request.pathResolver !== undefined) {
      analyzeRequest.pathResolver = request.pathResolver;
    }
    if (request.content !== undefined) {
      analyzeRequest.content = request.content;
    }
    const result = await analyzer.analyze(analyzeRequest);
    files.push(...result.files);
  }

  files.sort((a, b) => a.filePath.localeCompare(b.filePath));
  return { files };
}
