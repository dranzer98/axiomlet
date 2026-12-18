import { annotationsReporter } from "./annotations.js";
import { jsonReporter } from "./json.js";
import { markdownReporter } from "./markdown.js";
import { sarifReporter } from "./sarif.js";
import { terminalReporter } from "./terminal.js";
import type { ReportFormat, Reporter } from "./types.js";

export type { FindingSummary, ReportFormat, ReportInput, ReportMeta, Reporter } from "./types.js";
export { REPORT_FORMATS, SEVERITY_LEVELS, SEVERITY_RANK } from "./types.js";
export { filterFindingsByMinSeverity, isSeverity } from "./severity.js";
export { DEFAULT_REMEDIATION, remediationFor } from "./remediation.js";
export { terminalReporter, formatLocationSuffix } from "./terminal.js";
export { jsonReporter } from "./json.js";
export { sarifReporter } from "./sarif.js";
export {
  annotationsReporter,
  escapeAnnotationData,
  escapeAnnotationProperty,
  formatAnnotationLine,
} from "./annotations.js";
export { markdownReporter } from "./markdown.js";

export function isReportFormat(value: string): value is ReportFormat {
  return (
    value === "human" ||
    value === "json" ||
    value === "sarif" ||
    value === "annotations" ||
    value === "markdown"
  );
}

export function getReporter(format: ReportFormat): Reporter {
  switch (format) {
    case "human":
      return terminalReporter;
    case "json":
      return jsonReporter;
    case "sarif":
      return sarifReporter;
    case "annotations":
      return annotationsReporter;
    case "markdown":
      return markdownReporter;
  }
}
