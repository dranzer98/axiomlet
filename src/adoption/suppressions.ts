import type { Finding } from "../core/types.js";
import { matchAnyGlob } from "../shared/glob.js";
import type { SuppressionConfig } from "./types.js";

export interface SuppressionFilterResult {
  active: Finding[];
  suppressed: Finding[];
}

/**
 * Drop findings that match a config suppression (rule + optional path globs).
 * Does not validate reasons (validation happens at config load).
 */
export function filterConfigSuppressions(
  findings: readonly Finding[],
  suppressions: readonly SuppressionConfig[],
): SuppressionFilterResult {
  if (suppressions.length === 0) {
    return { active: [...findings], suppressed: [] };
  }

  const active: Finding[] = [];
  const suppressed: Finding[] = [];

  for (const finding of findings) {
    if (isConfigSuppressed(finding, suppressions)) {
      suppressed.push(finding);
    } else {
      active.push(finding);
    }
  }

  return { active, suppressed };
}

function isConfigSuppressed(finding: Finding, suppressions: readonly SuppressionConfig[]): boolean {
  for (const entry of suppressions) {
    if (entry.rule !== finding.ruleId) {
      continue;
    }
    if (entry.paths.length === 0) {
      return true;
    }
    if (matchAnyGlob(entry.paths, finding.filePath)) {
      return true;
    }
  }
  return false;
}
