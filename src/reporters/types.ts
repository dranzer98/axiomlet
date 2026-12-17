import type { Finding, Severity } from "../core/types.js";

/**
 * Reporter contracts for human and machine-readable output.
 */

export type ReportFormat = "human" | "json";

export interface FindingSummary {
  error: number;
  warning: number;
  info: number;
}

/** Optional human-oriented run context (ignored by the JSON reporter). */
export interface ReportMeta {
  /** Lines printed above findings in the human reporter. */
  preamble?: string[];
}

export interface ReportInput {
  findings: readonly Finding[];
  meta?: ReportMeta;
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

export const REPORT_FORMATS: readonly ReportFormat[] = ["human", "json"];
export const SEVERITY_LEVELS: readonly Severity[] = ["error", "warning", "info"];
