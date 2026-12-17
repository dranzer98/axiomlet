import type { Finding, Severity, SourceLocation } from "../core/types.js";
import { remediationFor } from "./remediation.js";
import type { ReportInput, Reporter } from "./types.js";

const SARIF_VERSION = "2.1.0";
const SARIF_SCHEMA = "https://json.schemastore.org/sarif-2.1.0.json";
const TOOL_NAME = "axiomlet";
const TOOL_INFORMATION_URI = "https://github.com/dranzer98/axiomlet";

type SarifLevel = "error" | "warning" | "note";

interface SarifRegion {
  startLine?: number;
  startColumn?: number;
  endLine?: number;
  endColumn?: number;
}

interface SarifPhysicalLocation {
  artifactLocation: { uri: string };
  region?: SarifRegion;
}

interface SarifResult {
  ruleId: string;
  level: SarifLevel;
  message: { text: string };
  locations: Array<{ physicalLocation: SarifPhysicalLocation }>;
  properties?: { remediation: string };
}

interface SarifReportingDescriptor {
  id: string;
  shortDescription: { text: string };
  fullDescription?: { text: string };
  help?: { text: string };
  defaultConfiguration?: { level: SarifLevel };
}

interface SarifLog {
  $schema: string;
  version: typeof SARIF_VERSION;
  runs: Array<{
    tool: {
      driver: {
        name: string;
        informationUri: string;
        version?: string;
        rules: SarifReportingDescriptor[];
      };
    };
    results: SarifResult[];
  }>;
}

function severityToSarifLevel(severity: Severity): SarifLevel {
  switch (severity) {
    case "error":
      return "error";
    case "warning":
      return "warning";
    case "info":
      return "note";
  }
}

function regionFromLocation(location: SourceLocation | undefined): SarifRegion | undefined {
  if (location === undefined) {
    return undefined;
  }
  const region: SarifRegion = {};
  if (location.line !== undefined) {
    region.startLine = location.line;
  }
  if (location.column !== undefined) {
    region.startColumn = location.column;
  }
  if (location.endLine !== undefined) {
    region.endLine = location.endLine;
  }
  if (location.endColumn !== undefined) {
    region.endColumn = location.endColumn;
  }
  if (
    region.startLine === undefined &&
    region.startColumn === undefined &&
    region.endLine === undefined &&
    region.endColumn === undefined
  ) {
    return undefined;
  }
  return region;
}

function serializeResult(finding: Finding): SarifResult {
  const remediation = remediationFor(finding);
  const physicalLocation: SarifPhysicalLocation = {
    artifactLocation: { uri: finding.filePath },
  };
  const region = regionFromLocation(finding.location);
  if (region !== undefined) {
    physicalLocation.region = region;
  }

  const messageText =
    finding.dependencyPath !== undefined && finding.dependencyPath.length > 0
      ? `${finding.message} path: ${finding.dependencyPath.join(" -> ")}`
      : finding.message;

  return {
    ruleId: finding.ruleId,
    level: severityToSarifLevel(finding.severity),
    message: { text: messageText },
    locations: [{ physicalLocation }],
    properties: { remediation },
  };
}

/**
 * Build stable rule descriptors from the findings in this run.
 * Order is first-seen rule id (findings are already sorted).
 */
function buildRuleDescriptors(findings: readonly Finding[]): SarifReportingDescriptor[] {
  const seen = new Set<string>();
  const rules: SarifReportingDescriptor[] = [];
  for (const finding of findings) {
    if (seen.has(finding.ruleId)) {
      continue;
    }
    seen.add(finding.ruleId);
    const remediation = remediationFor(finding);
    rules.push({
      id: finding.ruleId,
      shortDescription: { text: finding.ruleId },
      help: { text: remediation },
      defaultConfiguration: { level: severityToSarifLevel(finding.severity) },
    });
  }
  return rules;
}

/**
 * SARIF 2.1.0 reporter suitable for GitHub code scanning upload.
 * Ignores human preamble metadata. Deterministic key order for stable diffs.
 */
export const sarifReporter: Reporter = {
  id: "sarif",
  format(input: ReportInput): string {
    const diagnosticFindings: Finding[] = (input.diagnostics ?? []).map((diagnostic) => {
      const finding: Finding = {
        ruleId: "analyzer",
        severity: diagnostic.severity === "error" ? "error" : "warning",
        filePath: diagnostic.filePath,
        message: diagnostic.message,
        suggestion: "Fix the analyzer diagnostic (parse/read failure) and re-run.",
      };
      if (diagnostic.location !== undefined) {
        finding.location = { ...diagnostic.location };
      }
      return finding;
    });
    const allFindings = [...input.findings, ...diagnosticFindings];
    const rules = buildRuleDescriptors(allFindings);
    const results = allFindings.map(serializeResult);
    const driver: SarifLog["runs"][number]["tool"]["driver"] = {
      name: TOOL_NAME,
      informationUri: TOOL_INFORMATION_URI,
      rules,
    };
    if (input.meta?.toolVersion !== undefined && input.meta.toolVersion.length > 0) {
      driver.version = input.meta.toolVersion;
    }

    const payload: SarifLog = {
      $schema: SARIF_SCHEMA,
      version: SARIF_VERSION,
      runs: [
        {
          tool: { driver },
          results,
        },
      ],
    };
    return `${JSON.stringify(payload, null, 2)}\n`;
  },
};
