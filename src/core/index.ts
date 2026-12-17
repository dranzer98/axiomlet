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
