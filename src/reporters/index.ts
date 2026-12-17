import { jsonReporter } from "./json.js";
import { terminalReporter } from "./terminal.js";
import type { ReportFormat, Reporter } from "./types.js";

export type { FindingSummary, ReportFormat, ReportInput, ReportMeta, Reporter } from "./types.js";
export { REPORT_FORMATS, SEVERITY_LEVELS, SEVERITY_RANK } from "./types.js";
export { filterFindingsByMinSeverity, isSeverity } from "./severity.js";
export { terminalReporter } from "./terminal.js";
export { jsonReporter } from "./json.js";

export function isReportFormat(value: string): value is ReportFormat {
  return value === "human" || value === "json";
}

export function getReporter(format: ReportFormat): Reporter {
  switch (format) {
    case "human":
      return terminalReporter;
    case "json":
      return jsonReporter;
  }
}
