import type { Finding } from "../core/types.js";
import { summarizeFindings } from "../core/engine.js";

/**
 * Minimal human-readable findings formatter for `check` (full reporters land in M5).
 */
export function formatFindings(findings: readonly Finding[]): string {
  if (findings.length === 0) {
    return "No policy violations found.";
  }

  const lines: string[] = [];
  for (const finding of findings) {
    const loc =
      finding.location?.line !== undefined
        ? finding.location.column !== undefined
          ? `:${finding.location.line}:${finding.location.column}`
          : `:${finding.location.line}`
        : "";
    lines.push(
      `${finding.severity} ${finding.ruleId} ${finding.filePath}${loc} ${finding.message}`,
    );
    if (finding.suggestion !== undefined) {
      lines.push(`  suggestion: ${finding.suggestion}`);
    }
  }

  const summary = summarizeFindings(findings);
  lines.push("");
  lines.push(
    `Summary: ${findings.length} finding(s) (error=${summary.error} warning=${summary.warning} info=${summary.info})`,
  );
  return lines.join("\n");
}
