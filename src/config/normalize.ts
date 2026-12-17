import type { SuppressionConfig } from "../adoption/types.js";
import type { Severity } from "../core/types.js";
import type { AxiomletConfig, RuleConfig } from "./types.js";

/**
 * Normalize a validated raw config object into a stable AxiomletConfig.
 */
export function normalizeConfig(raw: Record<string, unknown>): AxiomletConfig {
  const rulesRaw = raw["rules"] as Record<string, Record<string, unknown>>;
  const rules: Record<string, RuleConfig> = {};

  for (const [ruleId, ruleValue] of Object.entries(rulesRaw)) {
    const entry: RuleConfig = {
      options: "options" in ruleValue ? ruleValue["options"] : {},
    };
    if ("severity" in ruleValue && typeof ruleValue["severity"] === "string") {
      entry.severity = ruleValue["severity"] as Severity;
    }
    rules[ruleId] = entry;
  }

  const include = Array.isArray(raw["include"]) ? (raw["include"] as string[]) : [];
  const exclude = Array.isArray(raw["exclude"]) ? (raw["exclude"] as string[]) : [];
  const languages =
    typeof raw["languages"] === "object" &&
    raw["languages"] !== null &&
    !Array.isArray(raw["languages"])
      ? { ...(raw["languages"] as Record<string, unknown>) }
      : {};

  const suppressionsRaw = Array.isArray(raw["suppressions"])
    ? (raw["suppressions"] as Array<Record<string, unknown>>)
    : [];
  const suppressions: SuppressionConfig[] = suppressionsRaw.map((entry) => {
    const paths = Array.isArray(entry["paths"]) ? ([...entry["paths"]] as string[]) : [];
    return {
      rule: String(entry["rule"]).trim(),
      reason: String(entry["reason"]).trim(),
      paths,
    };
  });

  const baseline = typeof raw["baseline"] === "string" ? (raw["baseline"] as string).trim() : "";

  return {
    version: 1,
    rules,
    include,
    exclude,
    languages,
    suppressions,
    baseline,
  };
}
