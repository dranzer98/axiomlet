import type { ArchitectureReportDiagnostic } from "../core/architecture-report.js";
import { summarizeFindings } from "../core/engine.js";
import type { Finding, SourceLocation } from "../core/types.js";
import { remediationFor } from "./remediation.js";
import type { ReportInput, Reporter } from "./types.js";

interface JsonFinding {
  ruleId: string;
  severity: Finding["severity"];
  filePath: string;
  message: string;
  location?: SourceLocation;
  /** Always present: rule suggestion or stable default remediation. */
  suggestion: string;
  dependencyPath?: string[];
}

interface JsonReport {
  findings: JsonFinding[];
  summary: {
    error: number;
    warning: number;
    info: number;
  };
  diagnostics?: ArchitectureReportDiagnostic[];
}

function serializeFinding(finding: Finding): JsonFinding {
  const serialized: JsonFinding = {
    ruleId: finding.ruleId,
    severity: finding.severity,
    filePath: finding.filePath,
    message: finding.message,
    suggestion: remediationFor(finding),
  };

  if (finding.location !== undefined) {
    const location: SourceLocation = {};
    if (finding.location.line !== undefined) {
      location.line = finding.location.line;
    }
    if (finding.location.column !== undefined) {
      location.column = finding.location.column;
    }
    if (finding.location.endLine !== undefined) {
      location.endLine = finding.location.endLine;
    }
    if (finding.location.endColumn !== undefined) {
      location.endColumn = finding.location.endColumn;
    }
    if (
      location.line !== undefined ||
      location.column !== undefined ||
      location.endLine !== undefined ||
      location.endColumn !== undefined
    ) {
      serialized.location = location;
    }
  }

  if (finding.dependencyPath !== undefined && finding.dependencyPath.length > 0) {
    serialized.dependencyPath = [...finding.dependencyPath];
  }

  return serialized;
}

/**
 * Machine-readable JSON reporter. Stable finding order; fixed summary key order.
 * Ignores human preamble metadata.
 */
export const jsonReporter: Reporter = {
  id: "json",
  format(input: ReportInput): string {
    const summaryCounts = summarizeFindings(input.findings);
    const payload: JsonReport = {
      findings: input.findings.map(serializeFinding),
      summary: {
        error: summaryCounts.error,
        warning: summaryCounts.warning,
        info: summaryCounts.info,
      },
    };
    if (input.diagnostics !== undefined && input.diagnostics.length > 0) {
      payload.diagnostics = input.diagnostics.map((diagnostic) => {
        const entry: ArchitectureReportDiagnostic = {
          filePath: diagnostic.filePath,
          severity: diagnostic.severity,
          message: diagnostic.message,
        };
        if (diagnostic.location !== undefined) {
          entry.location = { ...diagnostic.location };
        }
        return entry;
      });
    }
    return `${JSON.stringify(payload, null, 2)}\n`;
  },
};
