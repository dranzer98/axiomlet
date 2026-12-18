import type { SuppressionConfig } from "../adoption/types.js";
import type { Severity } from "../core/types.js";
import type {
  AxiomletConfig,
  ConditionalPolicy,
  ConditionalWhen,
  ProfileDefinition,
  RuleConfig,
} from "./types.js";

export interface NormalizedConfigWithDisables {
  config: AxiomletConfig;
  disabledRules: string[];
}

function normalizeRuleMap(rulesRaw: Record<string, unknown>): {
  rules: Record<string, RuleConfig>;
  disabledRules: string[];
} {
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
  return { rules, disabledRules };
}

function normalizeConditionals(raw: unknown): ConditionalPolicy[] {
  if (!Array.isArray(raw)) {
    return [];
  }
  const conditionals: ConditionalPolicy[] = [];
  for (const entry of raw) {
    if (typeof entry !== "object" || entry === null || Array.isArray(entry)) {
      continue;
    }
    const record = entry as Record<string, unknown>;
    const whenRaw =
      typeof record["when"] === "object" &&
      record["when"] !== null &&
      !Array.isArray(record["when"])
        ? (record["when"] as Record<string, unknown>)
        : {};
    const when: ConditionalWhen = {};
    if (Array.isArray(whenRaw["paths"])) {
      when.paths = [...(whenRaw["paths"] as string[])];
    }
    if (
      typeof whenRaw["env"] === "object" &&
      whenRaw["env"] !== null &&
      !Array.isArray(whenRaw["env"])
    ) {
      const env: Record<string, string> = {};
      for (const [key, value] of Object.entries(whenRaw["env"] as Record<string, unknown>)) {
        if (typeof value === "string") {
          env[key] = value;
        }
      }
      when.env = env;
    }
    const rulesRaw =
      typeof record["rules"] === "object" &&
      record["rules"] !== null &&
      !Array.isArray(record["rules"])
        ? (record["rules"] as Record<string, unknown>)
        : {};
    conditionals.push({
      when,
      rules: normalizeRuleMap(rulesRaw).rules,
    });
  }
  return conditionals;
}

function normalizeProfiles(raw: unknown): Record<string, ProfileDefinition> {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) {
    return {};
  }
  const profiles: Record<string, ProfileDefinition> = {};
  for (const [name, profile] of Object.entries(raw as Record<string, unknown>)) {
    if (typeof profile !== "object" || profile === null || Array.isArray(profile)) {
      continue;
    }
    const record = profile as Record<string, unknown>;
    const rulesRaw =
      typeof record["rules"] === "object" &&
      record["rules"] !== null &&
      !Array.isArray(record["rules"])
        ? (record["rules"] as Record<string, unknown>)
        : {};
    profiles[name] = { rules: normalizeRuleMap(rulesRaw).rules };
  }
  return profiles;
}

/**
 * Normalize a validated raw config object into a stable AxiomletConfig
 * plus any rule ids disabled via `false`.
 */
export function normalizeConfigWithDisables(
  raw: Record<string, unknown>,
): NormalizedConfigWithDisables {
  const { rules, disabledRules } = normalizeRuleMap(raw["rules"] as Record<string, unknown>);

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
  const conditionals = normalizeConditionals(raw["conditionals"]);
  const profiles = normalizeProfiles(raw["profiles"]);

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
      conditionals,
      profiles,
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
