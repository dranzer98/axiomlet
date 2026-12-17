import type { Finding } from "../core/types.js";

/**
 * Reporter contracts (terminal + JSON implementations in Milestone 5).
 */

export interface ReportInput {
  findings: Finding[];
}

export interface Reporter {
  readonly id: string;
  format(input: ReportInput): string;
}
