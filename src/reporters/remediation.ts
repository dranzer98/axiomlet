import type { Finding } from "../core/types.js";

/** Default remediation when a finding does not supply `suggestion`. */
export const DEFAULT_REMEDIATION =
  "Review the change, or adjust the rule configuration in .axiomlet.yml.";

/**
 * Resolve a human-oriented remediation string for a finding.
 * Prefers rule-provided `suggestion`; otherwise returns a stable default.
 */
export function remediationFor(finding: Finding): string {
  const suggestion = finding.suggestion?.trim();
  if (suggestion !== undefined && suggestion.length > 0) {
    return suggestion;
  }
  return DEFAULT_REMEDIATION;
}
