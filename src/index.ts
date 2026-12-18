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
  PolicyEngineCheckInput,
} from "./core/index.js";
export {
  compareFindings,
  filterChangeSet,
  createPolicyEngine,
  defaultPolicyEngine,
  summarizeFindings,
  hasErrorFindings,
  analyzeWithImportClosure,
  enrichIndirectReExports,
  formatDependencyPath,
  buildImportAdjacency,
  findDependencyPaths,
  dependencyPathFromReference,
  explainDependencyPath,
  formatDependencyPathNote,
  collectAnalyzerDiagnostics,
  buildArchitectureReport,
  formatArchitectureReportHuman,
} from "./core/index.js";
export type {
  FindDependencyPathsOptions,
  DependencyPathKind,
  DependencyPathExplanation,
  ArchitectureEdge,
  ArchitectureReport,
  ArchitectureReportDiagnostic,
  ArchitectureGroupDefinition,
  ArchitectureGroupMembership,
} from "./core/index.js";

export type {
  SuppressionConfig,
  BaselineFinding,
  BaselineDocument,
  InlineDirective,
  SuppressionFilterResult,
  SuppressionFilterOptions,
  InlineSuppressionFilterResult,
  BaselineFilterResult,
} from "./adoption/index.js";
export {
  findingIdentity,
  compareIdentities,
  BASELINE_VERSION,
  DEFAULT_BASELINE_FILENAME,
  filterConfigSuppressions,
  utcCalendarDate,
  isValidExpiresDate,
  parseInlineDirectives,
  filterInlineSuppressions,
  findingsToBaseline,
  baselineIdentitySet,
  filterBaselineFindings,
  parseBaselineDocument,
  loadBaselineFile,
  writeBaselineFile,
  writeFindingsBaseline,
} from "./adoption/index.js";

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
  PYTHON_EXTENSIONS,
  GO_EXTENSIONS,
  JAVA_EXTENSIONS,
  CSHARP_EXTENSIONS,
  analyzePaths,
  TypeScriptAnalyzer,
  typescriptAnalyzer,
  JavaScriptAnalyzer,
  javascriptAnalyzer,
  PythonAnalyzer,
  pythonAnalyzer,
  GoAnalyzer,
  goAnalyzer,
  JavaAnalyzer,
  javaAnalyzer,
  CsharpAnalyzer,
  csharpAnalyzer,
  createLanguageAnalyzer,
  PathResolver,
  explicitTsconfigFromLanguages,
} from "./analyzers/index.js";
export type {
  PathMapping,
  PathResolverOptions,
  CreateLanguageAnalyzerOptions,
} from "./analyzers/index.js";

export type {
  RuleConfig,
  AxiomletConfig,
  LoadConfigResult,
  LoadConfigOptions,
  ConfigLayer,
  ConfigPartition,
  LoadedConfigFile,
  NormalizedConfigWithDisables,
} from "./config/index.js";
export {
  ConfigError,
  DEFAULT_CONFIG_FILENAME,
  SUPPORTED_CONFIG_VERSION,
  validateRawConfig,
  normalizeConfig,
  normalizeConfigWithDisables,
  loadConfig,
  loadConfigFile,
  findConfigDirectory,
  mergeConfigs,
  mergeConfigLayers,
  loadConfigLayersForDirectory,
  loadConfigLayersForFile,
  nearestConfigKey,
  partitionChangeSetByConfig,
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

export { PLUGIN_API_VERSION } from "./plugins/index.js";
export type { AxiomletPlugin, LoadedPlugins } from "./plugins/index.js";
export {
  extractPluginExport,
  validatePluginShape,
  resolvePluginPath,
  loadPluginsFromPaths,
  loadConfiguredPlugins,
} from "./plugins/index.js";

export type { LoadedPack, ApplyPacksResult } from "./packs/index.js";
export {
  validateRawPack,
  resolvePackPath,
  loadPack,
  loadPacks,
  emptyPackConfig,
  applyConfiguredPacks,
} from "./packs/index.js";

export type {
  FindingSummary,
  ReportFormat,
  ReportInput,
  ReportMeta,
  Reporter,
} from "./reporters/index.js";
export {
  REPORT_FORMATS,
  SEVERITY_LEVELS,
  SEVERITY_RANK,
  filterFindingsByMinSeverity,
  isSeverity,
  isReportFormat,
  getReporter,
  terminalReporter,
  jsonReporter,
  sarifReporter,
  DEFAULT_REMEDIATION,
  remediationFor,
  formatLocationSuffix,
} from "./reporters/index.js";
export {
  listBuiltinRules,
  getBuiltinRule,
  noForbiddenImportsRule,
  architectureBoundariesRule,
  protectedPathsRule,
  requiredTestsRule,
  fileScopeRule,
  dependencyAllowlistRule,
  noCircularDependenciesRule,
  requiredFilesRule,
  ownershipRule,
  namingConventionsRule,
  changelogRequiredRule,
  documentationRequiredRule,
  requiredMigrationsRule,
  commitMessageRule,
  COMMIT_MESSAGE_FINDING_PATH,
  packageBoundariesRule,
  generatedFilesRule,
  GENERATED_STAMP_VERSION,
  GENERATED_STAMP_HEADER,
  computeGeneratedStampContents,
  buildGeneratedStampPayload,
  listFilesMatchingGlobs,
  globWalkRoot,
} from "./rules/index.js";
export type {
  NoForbiddenImportsOptions,
  ArchitectureBoundariesOptions,
  ArchitectureLayer,
  ProtectedPathsOptions,
  RequiredTestsOptions,
  TestMapping,
  FileScopeOptions,
  DependencyAllowlistOptions,
  NoCircularDependenciesOptions,
  RequiredFilesOptions,
  FileRequirement,
  OwnershipOptions,
  OwnershipEntry,
  NamingConventionsOptions,
  NamingConventionRule,
  NamingStyle,
  ChangelogRequiredOptions,
  DocumentationRequiredOptions,
  DocumentationRequirement,
  RequiredMigrationsOptions,
  MigrationMapping,
  CommitMessageOptions,
  PackageBoundariesOptions,
  ArchitecturePackage,
  PackageDiscoverSpec,
  PackageNameFrom,
  GeneratedFilesOptions,
  GeneratedFileGroup,
} from "./rules/index.js";
export { runCli, parseArgs, EXIT_SUCCESS, EXIT_VIOLATIONS, EXIT_ERROR } from "./cli/index.js";
export { matchGlob, matchAnyGlob, mapGlobPath, globToRegExp } from "./shared/glob.js";
