import { formatDependencyPath } from "../core/dependency-paths.js";
import type { Finding, Severity } from "../core/types.js";
import { remediationFor } from "./remediation.js";
import type { ReportInput, Reporter } from "./types.js";

type AnnotationCommand = "error" | "warning" | "notice";

/**
 * Escape values that appear after the final `::` in a workflow command.
 * See GitHub Actions workflow command encoding rules.
 */
export function escapeAnnotationData(value: string): string {
  return value.replace(/%/g, "%25").replace(/\r/g, "%0D").replace(/\n/g, "%0A");
}

/**
 * Escape workflow-command property values (`file`, `title`, etc.).
 * Encodes delimiter characters so commas and colons stay literal.
 */
export function escapeAnnotationProperty(value: string): string {
  return escapeAnnotationData(value).replace(/:/g, "%3A").replace(/,/g, "%2C");
}

function severityToCommand(severity: Severity): AnnotationCommand {
  switch (severity) {
    case "error":
      return "error";
    case "warning":
      return "warning";
    case "info":
      return "notice";
  }
}

function buildAnnotationMessage(finding: Finding): string {
  const parts = [finding.message, `remediation: ${remediationFor(finding)}`];
  if (finding.dependencyPath !== undefined && finding.dependencyPath.length > 0) {
    parts.push(`path: ${formatDependencyPath(finding.dependencyPath)}`);
  }
  return parts.join("\n");
}

/**
 * Format one finding as a GitHub Actions workflow command.
 * When printed to stdout/stderr in Actions, GitHub surfaces inline PR annotations.
 */
export function formatAnnotationLine(finding: Finding): string {
  const command = severityToCommand(finding.severity);
  const properties: string[] = [`file=${escapeAnnotationProperty(finding.filePath)}`];
  const line = finding.location?.line;
  if (line !== undefined) {
    properties.push(`line=${line}`);
  }
  const column = finding.location?.column;
  if (column !== undefined) {
    properties.push(`col=${column}`);
  }
  const endLine = finding.location?.endLine;
  if (endLine !== undefined) {
    properties.push(`endLine=${endLine}`);
  }
  const endColumn = finding.location?.endColumn;
  if (endColumn !== undefined) {
    properties.push(`endColumn=${endColumn}`);
  }
  properties.push(`title=${escapeAnnotationProperty(finding.ruleId)}`);

  const message = escapeAnnotationData(buildAnnotationMessage(finding));
  return `::${command} ${properties.join(",")}::${message}`;
}

function formatDiagnosticLine(params: {
  severity: "error" | "warning";
  filePath: string;
  message: string;
  line?: number;
  column?: number;
}): string {
  const command = params.severity === "error" ? "error" : "warning";
  const properties: string[] = [
    `file=${escapeAnnotationProperty(params.filePath)}`,
    "title=analyzer",
  ];
  if (params.line !== undefined) {
    properties.push(`line=${params.line}`);
  }
  if (params.column !== undefined) {
    properties.push(`col=${params.column}`);
  }
  return `::${command} ${properties.join(",")}::${escapeAnnotationData(params.message)}`;
}

/**
 * GitHub Actions annotations reporter (`--format annotations`).
 * Emits workflow commands only (no human preamble). Safe to run offline locally;
 * annotations appear when the same stdout is captured inside Actions.
 */
export const annotationsReporter: Reporter = {
  id: "annotations",
  format(input: ReportInput): string {
    const lines: string[] = [];
    for (const finding of input.findings) {
      lines.push(formatAnnotationLine(finding));
    }
    if (input.diagnostics !== undefined) {
      for (const diagnostic of input.diagnostics) {
        const params: {
          severity: "error" | "warning";
          filePath: string;
          message: string;
          line?: number;
          column?: number;
        } = {
          severity: diagnostic.severity === "error" ? "error" : "warning",
          filePath: diagnostic.filePath,
          message: diagnostic.message,
        };
        if (diagnostic.location?.line !== undefined) {
          params.line = diagnostic.location.line;
        }
        if (diagnostic.location?.column !== undefined) {
          params.column = diagnostic.location.column;
        }
        lines.push(formatDiagnosticLine(params));
      }
    }
    if (lines.length === 0) {
      return "";
    }
    return `${lines.join("\n")}\n`;
  },
};
