import { formatDependencyPath } from "../core/dependency-paths.js";
import { summarizeFindings } from "../core/engine.js";
import type { Finding } from "../core/types.js";
import { remediationFor } from "./remediation.js";
import type { ReportInput, Reporter } from "./types.js";

/**
 * Format `:line` or `:line:column` when those fields are known.
 * Never invents missing numbers; omits the suffix when line is unknown.
 */
export function formatLocationSuffix(finding: Finding): string {
  const line = finding.location?.line;
  if (line === undefined) {
    return "";
  }
  const column = finding.location?.column;
  if (column !== undefined) {
    return `:${line}:${column}`;
  }
  return `:${line}`;
}

function formatFindingLine(finding: Finding): string[] {
  const location = formatLocationSuffix(finding);
  const lines = [
    `${finding.severity} ${finding.ruleId} ${finding.filePath}${location} ${finding.message}`,
    `  remediation: ${remediationFor(finding)}`,
  ];
  if (finding.dependencyPath !== undefined && finding.dependencyPath.length > 0) {
    lines.push(`  path: ${formatDependencyPath(finding.dependencyPath)}`);
  }
  return lines;
}

/**
 * Human-readable terminal reporter with summary counts.
 * Always prints file path; prints line/column when present; always prints remediation.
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

    if (input.diagnostics !== undefined && input.diagnostics.length > 0) {
      lines.push("");
      lines.push(`Analyzer diagnostics: ${input.diagnostics.length}`);
      for (const diagnostic of input.diagnostics) {
        const location =
          diagnostic.location?.line !== undefined
            ? diagnostic.location.column !== undefined
              ? `:${diagnostic.location.line}:${diagnostic.location.column}`
              : `:${diagnostic.location.line}`
            : "";
        lines.push(
          `  ${diagnostic.severity} ${diagnostic.filePath}${location} ${diagnostic.message}`,
        );
      }
    }

    return `${lines.join("\n")}\n`;
  },
};
