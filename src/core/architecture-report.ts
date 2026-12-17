import type { AnalysisResult, AnalyzerDiagnostic } from "../analyzers/types.js";
import { findCyclesTouching } from "../rules/no-circular-dependencies.js";
import type { ChangeSet } from "./types.js";
import { formatDependencyPath } from "./dependency-paths.js";

export interface ArchitectureEdge {
  from: string;
  to: string;
  specifier: string;
  viaReExport: boolean;
  viaPath?: string[];
}

export interface ArchitectureReportDiagnostic {
  filePath: string;
  severity: AnalyzerDiagnostic["severity"];
  message: string;
  location?: AnalyzerDiagnostic["location"];
}

export interface ArchitectureGroupMembership {
  kind: "layer" | "package";
  name: string;
  files: string[];
}

export interface ArchitectureReport {
  changeSetFiles: string[];
  analyzedFiles: number;
  edges: ArchitectureEdge[];
  cycles: string[];
  diagnostics: ArchitectureReportDiagnostic[];
  groups: ArchitectureGroupMembership[];
}

export interface ArchitectureGroupDefinition {
  kind: "layer" | "package";
  name: string;
  paths: string[];
}

/**
 * Collect analyzer diagnostics in stable file/message order.
 */
export function collectAnalyzerDiagnostics(
  analysis: AnalysisResult,
): ArchitectureReportDiagnostic[] {
  const collected: ArchitectureReportDiagnostic[] = [];
  for (const file of analysis.files) {
    if (file.diagnostics === undefined || file.diagnostics.length === 0) {
      continue;
    }
    for (const diagnostic of file.diagnostics) {
      const entry: ArchitectureReportDiagnostic = {
        filePath: file.filePath,
        severity: diagnostic.severity,
        message: diagnostic.message,
      };
      if (diagnostic.location !== undefined) {
        entry.location = { ...diagnostic.location };
      }
      collected.push(entry);
    }
  }
  collected.sort((a, b) => {
    const byPath = a.filePath.localeCompare(b.filePath);
    if (byPath !== 0) {
      return byPath;
    }
    return a.message.localeCompare(b.message);
  });
  return collected;
}

/**
 * Build a deterministic architecture report for the change-set analysis graph.
 */
export function buildArchitectureReport(options: {
  analysis: AnalysisResult;
  changeSet: ChangeSet;
  groups?: readonly ArchitectureGroupDefinition[];
  matchGroup?: (paths: readonly string[], filePath: string) => boolean;
}): ArchitectureReport {
  const changeSetFiles = options.changeSet.files
    .map((file) => file.path.replaceAll("\\", "/"))
    .sort((a, b) => a.localeCompare(b));
  const changed = new Set(
    options.changeSet.files
      .filter((file) => file.kind !== "deleted")
      .map((file) => file.path.replaceAll("\\", "/")),
  );

  const edges: ArchitectureEdge[] = [];
  for (const file of options.analysis.files) {
    for (const reference of file.imports) {
      if (reference.resolvedPath === undefined) {
        continue;
      }
      const edge: ArchitectureEdge = {
        from: file.filePath,
        to: reference.resolvedPath.replaceAll("\\", "/"),
        specifier: reference.specifier,
        viaReExport: reference.viaReExport === true,
      };
      if (reference.viaPath !== undefined && reference.viaPath.length > 0) {
        edge.viaPath = [...reference.viaPath];
      }
      edges.push(edge);
    }
  }
  edges.sort((a, b) => {
    const byFrom = a.from.localeCompare(b.from);
    if (byFrom !== 0) {
      return byFrom;
    }
    const byTo = a.to.localeCompare(b.to);
    if (byTo !== 0) {
      return byTo;
    }
    const bySpec = a.specifier.localeCompare(b.specifier);
    if (bySpec !== 0) {
      return bySpec;
    }
    return Number(a.viaReExport) - Number(b.viaReExport);
  });

  const cycles = findCyclesTouching(options.analysis.files, changed, true)
    .map((cycle) => formatDependencyPath([...cycle.nodes, cycle.nodes[0]!]))
    .sort((a, b) => a.localeCompare(b));

  const groups: ArchitectureGroupMembership[] = [];
  if (options.groups !== undefined && options.matchGroup !== undefined) {
    for (const group of options.groups) {
      const files = options.analysis.files
        .map((file) => file.filePath)
        .filter((filePath) => options.matchGroup!(group.paths, filePath))
        .sort((a, b) => a.localeCompare(b));
      groups.push({ kind: group.kind, name: group.name, files });
    }
    groups.sort((a, b) => {
      const byKind = a.kind.localeCompare(b.kind);
      if (byKind !== 0) {
        return byKind;
      }
      return a.name.localeCompare(b.name);
    });
  }

  return {
    changeSetFiles,
    analyzedFiles: options.analysis.files.length,
    edges,
    cycles,
    diagnostics: collectAnalyzerDiagnostics(options.analysis),
    groups,
  };
}

/**
 * Human-readable architecture report text.
 */
export function formatArchitectureReportHuman(report: ArchitectureReport): string {
  const lines: string[] = [];
  lines.push(`Architecture report`);
  lines.push(`Changed files: ${report.changeSetFiles.length}`);
  lines.push(`Analyzed files: ${report.analyzedFiles}`);
  lines.push(`Edges: ${report.edges.length}`);
  lines.push(`Cycles (touching change set): ${report.cycles.length}`);
  lines.push(`Analyzer diagnostics: ${report.diagnostics.length}`);
  lines.push("");

  if (report.groups.length > 0) {
    lines.push("Groups:");
    for (const group of report.groups) {
      lines.push(`  ${group.kind} ${group.name}: ${group.files.length} file(s)`);
      for (const file of group.files) {
        lines.push(`    ${file}`);
      }
    }
    lines.push("");
  }

  if (report.cycles.length > 0) {
    lines.push("Cycles:");
    for (const cycle of report.cycles) {
      lines.push(`  ${cycle}`);
    }
    lines.push("");
  }

  lines.push("Edges:");
  if (report.edges.length === 0) {
    lines.push("  (none)");
  } else {
    for (const edge of report.edges) {
      const via =
        edge.viaReExport === true
          ? edge.viaPath !== undefined && edge.viaPath.length > 0
            ? ` [re-export via ${edge.viaPath.join(" -> ")}]`
            : " [re-export]"
          : "";
      lines.push(`  ${edge.from} -> ${edge.to} (${edge.specifier})${via}`);
    }
  }

  if (report.diagnostics.length > 0) {
    lines.push("");
    lines.push("Analyzer diagnostics:");
    for (const diagnostic of report.diagnostics) {
      lines.push(`  ${diagnostic.severity} ${diagnostic.filePath} ${diagnostic.message}`);
    }
  }

  return `${lines.join("\n")}\n`;
}
