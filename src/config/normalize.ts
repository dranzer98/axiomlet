import type { AxiomletConfig, RuleConfig } from "./types.js";
import type { Severity } from "../core/types.js";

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

  return {
    version: 1,
    rules,
    include,
    exclude,
    languages,
  };
}
