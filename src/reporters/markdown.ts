import { formatDependencyPath } from "../core/dependency-paths.js";
import { summarizeFindings } from "../core/engine.js";
import type { Finding } from "../core/types.js";
import { formatLocationSuffix } from "./terminal.js";
import { remediationFor } from "./remediation.js";
import type { ReportInput, Reporter } from "./types.js";

/**
 * Escape text for Markdown inline code spans by wrapping with enough backticks.
 */
function inlineCode(value: string): string {
  const longest = (value.match(/`+/g) ?? []).reduce((max, run) => Math.max(max, run.length), 0);
  const fence = "`".repeat(Math.max(1, longest + 1));
  return `${fence}${value}${fence}`;
}

function formatFindingHeading(finding: Finding): string {
  const location = formatLocationSuffix(finding);
  return `### ${finding.severity} ${inlineCode(finding.ruleId)} in ${inlineCode(`${finding.filePath}${location}`)}`;
}

function formatFindingBlock(finding: Finding): string[] {
  const lines = [formatFindingHeading(finding), "", finding.message, ""];
  lines.push(`- Remediation: ${remediationFor(finding)}`);
  if (finding.dependencyPath !== undefined && finding.dependencyPath.length > 0) {
    lines.push(`- Path: ${inlineCode(formatDependencyPath(finding.dependencyPath))}`);
  }
  lines.push("");
  return lines;
}

/**
 * Markdown reporter for GitHub Actions job summaries (`--format markdown`).
 * Workflows append stdout to `$GITHUB_STEP_SUMMARY`. The engine stays offline;
 * posting is owned by the workflow.
 */
export const markdownReporter: Reporter = {
  id: "markdown",
  format(input: ReportInput): string {
    const lines: string[] = ["# Axiomlet policy check", ""];

    if (input.meta?.preamble !== undefined && input.meta.preamble.length > 0) {
      for (const line of input.meta.preamble) {
        lines.push(`> ${line}`);
      }
      lines.push("");
    }

    if (input.findings.length === 0) {
      lines.push("No policy violations found.", "");
    } else {
      const summary = summarizeFindings(input.findings);
      lines.push(
        `**Summary:** ${input.findings.length} finding(s) (error=${summary.error} warning=${summary.warning} info=${summary.info})`,
        "",
        "## Findings",
        "",
      );
      for (const finding of input.findings) {
        lines.push(...formatFindingBlock(finding));
      }
    }

    if (input.diagnostics !== undefined && input.diagnostics.length > 0) {
      lines.push("## Analyzer diagnostics", "");
      for (const diagnostic of input.diagnostics) {
        const location =
          diagnostic.location?.line !== undefined
            ? diagnostic.location.column !== undefined
              ? `:${diagnostic.location.line}:${diagnostic.location.column}`
              : `:${diagnostic.location.line}`
            : "";
        lines.push(
          `- **${diagnostic.severity}** ${inlineCode(`${diagnostic.filePath}${location}`)}: ${diagnostic.message}`,
        );
      }
      lines.push("");
    }

    return `${lines.join("\n")}\n`;
  },
};
