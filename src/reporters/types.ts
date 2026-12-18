import type { ArchitectureReportDiagnostic } from "../core/architecture-report.js";
import type { Finding, Severity } from "../core/types.js";

/**
 * Reporter contracts for human and machine-readable output.
 */

export type ReportFormat = "human" | "json" | "sarif" | "annotations" | "markdown";

export interface FindingSummary {
  error: number;
  warning: number;
  info: number;
}

/** Optional run context (human preamble; SARIF tool version). */
export interface ReportMeta {
  /** Lines printed above findings in the human reporter. */
  preamble?: string[];
  /** Tool version embedded in SARIF `runs[].tool.driver.version`. */
  toolVersion?: string;
}

export interface ReportInput {
  findings: readonly Finding[];
  meta?: ReportMeta;
  /** Analyzer diagnostics collected during language analysis. */
  diagnostics?: readonly ArchitectureReportDiagnostic[];
}

export interface Reporter {
  readonly id: string;
  format(input: ReportInput): string;
}

export const SEVERITY_RANK: Record<Severity, number> = {
  info: 1,
  warning: 2,
  error: 3,
};

export const REPORT_FORMATS: readonly ReportFormat[] = [
  "human",
  "json",
  "sarif",
  "annotations",
  "markdown",
];
export const SEVERITY_LEVELS: readonly Severity[] = ["error", "warning", "info"];
