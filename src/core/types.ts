/**
 * Shared, language-agnostic types for the Axiomlet engine.
 * Policy evaluation and language analysis must depend on these contracts,
 * not on CLI or TypeScript-specific details.
 */

import type { AnalysisResult } from "../analyzers/types.js";
import type { FileContentProvider } from "../git/content.js";

export type Severity = "error" | "warning" | "info";

export interface SourceLocation {
  /** 1-based line number when known. */
  line?: number;
  /** 1-based column number when known. */
  column?: number;
  /** Optional end line for multi-line spans. */
  endLine?: number;
  /** Optional end column for multi-line spans. */
  endColumn?: number;
}

export interface Finding {
  ruleId: string;
  severity: Severity;
  /** Repository-relative file path. */
  filePath: string;
  message: string;
  location?: SourceLocation;
  /**
   * Optional suggested remediation (shown in human and SARIF reports).
   * When omitted, reporters fall back to a stable default remediation string.
   */
  suggestion?: string;
  /**
   * Optional dependency hop list explaining how the finding source reaches a target
   * (including endpoints). Reporters print this when present.
   */
  dependencyPath?: string[];
}

export type ChangeKind = "added" | "modified" | "deleted" | "renamed";

/**
 * A single changed path in a repository. Produced by Git integration (Milestone 2+).
 */
export interface ChangedFile {
  path: string;
  kind: ChangeKind;
  /** Present when kind is "renamed". */
  previousPath?: string;
}

/**
 * Set of files to analyze for a check run.
 */
export interface ChangeSet {
  files: ChangedFile[];
  /** Optional Git base reference used to compute the set. */
  baseRef?: string;
  /** True when the set was derived from the index (staged). */
  staged?: boolean;
}

export interface RuleContext {
  /** Absolute path to the repository root. */
  repositoryRoot: string;
  changeSet: ChangeSet;
  /** Rule-specific options from configuration (validated by the rule). */
  options: unknown;
  /** Effective severity for findings from this rule run. */
  severity: Severity;
  /** Normalized language analysis available to import-aware rules. */
  analysis: AnalysisResult;
  /**
   * Commit subjects for the change-set range (`baseRef...HEAD`), oldest first.
   * Omitted or empty when there is no base ref or the range has no commits.
   */
  commitSubjects?: readonly string[];
  /**
   * Snapshot-aware content / existence checks for the selected change set.
   * When omitted, rules that need disk presence fall back to the working tree.
   */
  content?: FileContentProvider;
}

export interface Rule {
  readonly id: string;
  readonly description: string;
  readonly defaultSeverity: Severity;
  /**
   * Validate and normalize rule options. Throw a descriptive Error on invalid input.
   */
  validateOptions(options: unknown): unknown;
  /**
   * Evaluate the rule against the given context.
   * Must be deterministic for a fixed repository state and options.
   */
  evaluate(context: RuleContext): Finding[] | Promise<Finding[]>;
}

export interface EngineResult {
  findings: Finding[];
}

export interface PolicyEngineCheckInput {
  repositoryRoot: string;
  changeSet: ChangeSet;
  /** Enabled rules with pre-validated options and resolved severity. */
  rules: Array<{
    rule: Rule;
    options: unknown;
    severity: Severity;
  }>;
  analysis: AnalysisResult;
  /** Optional commit subjects for rules that inspect the change-set commit range. */
  commitSubjects?: readonly string[];
  /** Optional snapshot-aware content provider shared with rules. */
  content?: FileContentProvider;
}

/**
 * Coordinates analyzers and rules to produce ordered findings.
 */
export interface PolicyEngine {
  check(input: PolicyEngineCheckInput): Promise<EngineResult>;
}

/**
 * Stable ordering for findings: file path, then line, then column, then rule id, then message.
 */
export function compareFindings(a: Finding, b: Finding): number {
  const byPath = a.filePath.localeCompare(b.filePath);
  if (byPath !== 0) {
    return byPath;
  }
  const aLine = a.location?.line ?? 0;
  const bLine = b.location?.line ?? 0;
  if (aLine !== bLine) {
    return aLine - bLine;
  }
  const aCol = a.location?.column ?? 0;
  const bCol = b.location?.column ?? 0;
  if (aCol !== bCol) {
    return aCol - bCol;
  }
  const byRule = a.ruleId.localeCompare(b.ruleId);
  if (byRule !== 0) {
    return byRule;
  }
  return a.message.localeCompare(b.message);
}
