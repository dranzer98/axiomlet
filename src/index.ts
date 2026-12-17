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
export {
  AnalyzerRegistry,
  createDefaultAnalyzerRegistry,
  defaultAnalyzerRegistry,
  detectLanguage,
  TYPESCRIPT_EXTENSIONS,
  JAVASCRIPT_EXTENSIONS,
  analyzePaths,
  TypeScriptAnalyzer,
  typescriptAnalyzer,
  JavaScriptAnalyzer,
  javascriptAnalyzer,
} from "./analyzers/index.js";

export type {
  RuleConfig,
  AxiomletConfig,
  LoadConfigResult,
  LoadConfigOptions,
} from "./config/index.js";
export {
  ConfigError,
  DEFAULT_CONFIG_FILENAME,
  SUPPORTED_CONFIG_VERSION,
  validateRawConfig,
  normalizeConfig,
  loadConfig,
  findConfigDirectory,
} from "./config/index.js";

export type { GitChangeOptions, GitClient } from "./git/index.js";
export {
  SystemGitClient,
  defaultGitClient,
  getRepositoryRoot,
  GitError,
  parseNameStatusZ,
  parseNulPathsAsAdded,
  mergeChangedFiles,
} from "./git/index.js";

export type { ReportInput, Reporter } from "./reporters/index.js";
export { listBuiltinRules } from "./rules/index.js";
export { runCli, parseArgs, EXIT_SUCCESS, EXIT_VIOLATIONS, EXIT_ERROR } from "./cli/index.js";
