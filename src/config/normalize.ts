import type { SuppressionConfig } from "../adoption/types.js";
import type { Severity } from "../core/types.js";
import type { AxiomletConfig, RuleConfig } from "./types.js";

export interface NormalizedConfigWithDisables {
  config: AxiomletConfig;
  disabledRules: string[];
}

/**
 * Normalize a validated raw config object into a stable AxiomletConfig
 * plus any rule ids disabled via `false`.
 */
export function normalizeConfigWithDisables(
  raw: Record<string, unknown>,
): NormalizedConfigWithDisables {
  const rulesRaw = raw["rules"] as Record<string, unknown>;
  const rules: Record<string, RuleConfig> = {};
  const disabledRules: string[] = [];

  for (const [ruleId, ruleValue] of Object.entries(rulesRaw)) {
    if (ruleValue === false) {
      disabledRules.push(ruleId);
      continue;
    }
    const objectValue = ruleValue as Record<string, unknown>;
    const entry: RuleConfig = {
      options: "options" in objectValue ? objectValue["options"] : {},
    };
    if ("severity" in objectValue && typeof objectValue["severity"] === "string") {
      entry.severity = objectValue["severity"] as Severity;
    }
    rules[ruleId] = entry;
  }

  disabledRules.sort((a, b) => a.localeCompare(b));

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
    const normalized: SuppressionConfig = {
      rule: String(entry["rule"]).trim(),
      reason: String(entry["reason"]).trim(),
      paths,
    };
    if (typeof entry["expires"] === "string" && entry["expires"].trim().length > 0) {
      normalized.expires = entry["expires"].trim();
    }
    return normalized;
  });

  const baseline = typeof raw["baseline"] === "string" ? (raw["baseline"] as string).trim() : "";
  const plugins = Array.isArray(raw["plugins"])
    ? (raw["plugins"] as string[]).map((entry) => entry.trim())
    : [];
  const packs = Array.isArray(raw["packs"])
    ? (raw["packs"] as string[]).map((entry) => entry.trim())
    : [];

  return {
    config: {
      version: 1,
      rules,
      include,
      exclude,
      languages,
      suppressions,
      baseline,
      plugins,
      packs,
    },
    disabledRules,
  };
}

/**
 * Normalize a validated raw config object into a stable AxiomletConfig.
 * Rule ids set to `false` are omitted (and recorded only via normalizeConfigWithDisables).
 */
export function normalizeConfig(raw: Record<string, unknown>): AxiomletConfig {
  return normalizeConfigWithDisables(raw).config;
}
