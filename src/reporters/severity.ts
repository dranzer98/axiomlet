import type { Finding, Severity } from "../core/types.js";
import { SEVERITY_RANK } from "./types.js";

/**
 * Keep findings at or above the given minimum severity.
 * Preserves input order (engine already sorts deterministically).
 */
export function filterFindingsByMinSeverity(
  findings: readonly Finding[],
  minSeverity: Severity,
): Finding[] {
  const minRank = SEVERITY_RANK[minSeverity];
  return findings.filter((finding) => SEVERITY_RANK[finding.severity] >= minRank);
}

export function isSeverity(value: string): value is Severity {
  return value === "error" || value === "warning" || value === "info";
}
