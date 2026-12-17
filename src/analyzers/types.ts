import type { SourceLocation } from "../core/types.js";

/**
 * Language-agnostic analyzer contracts.
 * Concrete analyzers (TypeScript, JavaScript, …) implement these in later milestones.
 */

export interface ImportReference {
  /** Specifier as written in source (e.g. "./foo", "@app/domain"). */
  specifier: string;
  /** Resolved path when the analyzer can resolve it; otherwise omitted. */
  resolvedPath?: string;
  location: SourceLocation;
  /** true for `import type` / equivalent type-only imports when known. */
  isTypeOnly?: boolean;
}

export interface AnalyzedFile {
  /** Repository-relative path. */
  filePath: string;
  languageId: string;
  imports: ImportReference[];
  /** Optional diagnostics from parse/analysis failures (never silent). */
  diagnostics?: AnalyzerDiagnostic[];
}

export interface AnalyzerDiagnostic {
  message: string;
  location?: SourceLocation;
  severity: "error" | "warning";
}

export interface AnalysisResult {
  files: AnalyzedFile[];
}

export interface AnalyzeRequest {
  repositoryRoot: string;
  /** Repository-relative paths to analyze. */
  filePaths: string[];
}

/**
 * Extracts language-specific structure into a normalized shape for the policy engine.
 * Analyzers must not execute repository source code.
 */
export interface LanguageAnalyzer {
  readonly id: string;
  /** File extensions this analyzer handles, including the leading dot. */
  readonly extensions: readonly string[];
  supports(filePath: string): boolean;
  analyze(request: AnalyzeRequest): Promise<AnalysisResult>;
}
