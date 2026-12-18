import type { SourceLocation } from "../core/types.js";
import type { FileContentProvider } from "../git/content.js";
import type { PathResolver } from "./shared/tsconfig-paths.js";

/**
 * Language-agnostic analyzer contracts.
 * Concrete analyzers implement these and produce normalized AnalysisResult data.
 */

export interface ImportReference {
  /** Specifier as written in source (e.g. "./foo", "@app/domain"). */
  specifier: string;
  /** Resolved path when the analyzer can resolve it; otherwise omitted. */
  resolvedPath?: string;
  location: SourceLocation;
  /** true for `import type` / equivalent type-only imports when known. */
  isTypeOnly?: boolean;
  /** true for `export ... from` / `export * from` re-exports. */
  isReExport?: boolean;
  /** true for literal `import()` / `require()` dynamic loads. */
  isDynamic?: boolean;
  /**
   * true when this reference was added by following barrel re-exports from a
   * direct import (indirect dependency through a re-export chain).
   */
  viaReExport?: boolean;
  /**
   * Intermediate resolved modules in a re-export chain (oldest-first),
   * excluding the importing seed file and the final `resolvedPath` target.
   */
  viaPath?: string[];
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
  /** Optional path-alias resolver (tsconfig/jsconfig `paths`). */
  pathResolver?: PathResolver;
  /**
   * Snapshot-aware content reader. When omitted, analyzers read the working tree.
   * Staged / base checks should pass a provider so analysis matches the change set.
   */
  content?: FileContentProvider;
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
