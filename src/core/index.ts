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
} from "./types.js";
export { compareFindings } from "./types.js";
export { filterChangeSet } from "./filter-changeset.js";
export {
  createPolicyEngine,
  defaultPolicyEngine,
  summarizeFindings,
  hasErrorFindings,
} from "./engine.js";
export { analyzeWithImportClosure, enrichIndirectReExports } from "./expand-analysis.js";
export {
  formatDependencyPath,
  buildImportAdjacency,
  findDependencyPaths,
  dependencyPathFromReference,
  explainDependencyPath,
  formatDependencyPathNote,
  type FindDependencyPathsOptions,
  type DependencyPathKind,
  type DependencyPathExplanation,
} from "./dependency-paths.js";
export {
  collectAnalyzerDiagnostics,
  buildArchitectureReport,
  formatArchitectureReportHuman,
  type ArchitectureEdge,
  type ArchitectureReport,
  type ArchitectureReportDiagnostic,
  type ArchitectureGroupDefinition,
  type ArchitectureGroupMembership,
} from "./architecture-report.js";
