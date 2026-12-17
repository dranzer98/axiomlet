/**
 * Public package entry. CLI is also available via the `axiomlet` bin.
 */

export type {
  Severity,
  SourceLocation,
  Finding,
  ChangeKind,
  ChangedFile,
  ChangeSet,
  RuleContext,
  Rule,
  EngineResult,
  PolicyEngine,
} from "./core/index.js";
export { compareFindings } from "./core/index.js";

export type {
  ImportReference,
  AnalyzedFile,
  AnalyzerDiagnostic,
  AnalysisResult,
  AnalyzeRequest,
  LanguageAnalyzer,
} from "./analyzers/index.js";
export { AnalyzerRegistry, defaultAnalyzerRegistry } from "./analyzers/index.js";

export type { RuleConfig, AxiomletConfig } from "./config/index.js";
export type { GitChangeOptions, GitClient } from "./git/index.js";
export type { ReportInput, Reporter } from "./reporters/index.js";
export { listBuiltinRules } from "./rules/index.js";
export { runCli, parseArgs, EXIT_SUCCESS, EXIT_VIOLATIONS, EXIT_ERROR } from "./cli/index.js";
