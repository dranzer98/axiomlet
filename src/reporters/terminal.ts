import { summarizeFindings } from "../core/engine.js";
import type { Finding } from "../core/types.js";
import type { ReportInput, Reporter } from "./types.js";

function formatLocation(finding: Finding): string {
  if (finding.location?.line === undefined) {
    return "";
  }
  if (finding.location.column !== undefined) {
    return `:${finding.location.line}:${finding.location.column}`;
  }
  return `:${finding.location.line}`;
}

function formatFindingLine(finding: Finding): string[] {
  const lines = [
    `${finding.severity} ${finding.ruleId} ${finding.filePath}${formatLocation(finding)} ${finding.message}`,
  ];
  if (finding.suggestion !== undefined) {
    lines.push(`  suggestion: ${finding.suggestion}`);
  }
  return lines;
}

/**
 * Human-readable terminal reporter with summary counts.
 */
export const terminalReporter: Reporter = {
  id: "terminal",
  format(input: ReportInput): string {
    const lines: string[] = [];

    if (input.meta?.preamble !== undefined && input.meta.preamble.length > 0) {
      lines.push(...input.meta.preamble);
      lines.push("");
    }

    if (input.findings.length === 0) {
      lines.push("No policy violations found.");
    } else {
      for (const finding of input.findings) {
        lines.push(...formatFindingLine(finding));
      }
      const summary = summarizeFindings(input.findings);
      lines.push("");
      lines.push(
        `Summary: ${input.findings.length} finding(s) (error=${summary.error} warning=${summary.warning} info=${summary.info})`,
      );
    }

    return `${lines.join("\n")}\n`;
  },
};
