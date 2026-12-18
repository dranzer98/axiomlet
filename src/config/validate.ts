import { ConfigError } from "./errors.js";
import { SUPPORTED_CONFIG_VERSION } from "./defaults.js";
import type { Severity } from "../core/types.js";

const SEVERITIES = new Set<Severity>(["error", "warning", "info"]);

const ALLOWED_TOP_LEVEL = new Set([
  "version",
  "rules",
  "include",
  "exclude",
  "languages",
  "suppressions",
  "baseline",
  "plugins",
  "packs",
  "conditionals",
  "profiles",
]);

function validateRuleMapping(
  rules: unknown,
  field: string,
  configPath: string | undefined,
  allowFalse: boolean,
): asserts rules is Record<string, unknown> {
  if (!isPlainObject(rules)) {
    throw new ConfigError(
      `"${field}" must be a mapping of rule id to rule configuration.`,
      configPath,
    );
  }
  for (const [ruleId, ruleValue] of Object.entries(rules)) {
    if (ruleId.trim().length === 0) {
      throw new ConfigError("Rule ids must be non-empty strings.", configPath);
    }
    if (allowFalse && ruleValue === false) {
      continue;
    }
    if (!isPlainObject(ruleValue)) {
      throw new ConfigError(
        allowFalse
          ? `Rule "${ruleId}" must be a mapping with optional severity and options, or false to disable an inherited rule.`
          : `"${field}.${ruleId}" must be a mapping with optional severity and options.`,
        configPath,
      );
    }
    for (const key of Object.keys(ruleValue)) {
      if (key !== "severity" && key !== "options") {
        throw new ConfigError(
          `Rule "${ruleId}" has unknown key "${key}". Allowed keys: severity, options.`,
          configPath,
        );
      }
    }
    if ("severity" in ruleValue) {
      const severity = ruleValue["severity"];
      if (typeof severity !== "string" || !SEVERITIES.has(severity as Severity)) {
        throw new ConfigError(
          `Rule "${ruleId}" has invalid severity ${JSON.stringify(severity)}. Expected one of: error, warning, info.`,
          configPath,
        );
      }
    }
  }
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function assertStringArray(
  value: unknown,
  field: string,
  configPath: string | undefined,
): asserts value is string[] {
  if (!Array.isArray(value)) {
    throw new ConfigError(`"${field}" must be an array of strings.`, configPath);
  }
  for (let i = 0; i < value.length; i += 1) {
    if (typeof value[i] !== "string") {
      throw new ConfigError(`"${field}[${i}]" must be a string.`, configPath);
    }
  }
}

/**
 * Validate raw YAML/JSON document shape for Axiomlet config version 1.
 * Returns the raw object unchanged (normalization is separate).
 */
export function validateRawConfig(raw: unknown, configPath?: string): Record<string, unknown> {
  if (raw === null || raw === undefined) {
    throw new ConfigError(
      "Configuration is empty. Expected a YAML mapping with version and rules.",
      configPath,
    );
  }

  if (!isPlainObject(raw)) {
    throw new ConfigError(
      "Configuration must be a YAML mapping (object) at the top level.",
      configPath,
    );
  }

  for (const key of Object.keys(raw)) {
    if (!ALLOWED_TOP_LEVEL.has(key)) {
      throw new ConfigError(
        `Unknown top-level key "${key}". Allowed keys: version, rules, include, exclude, languages, suppressions, baseline, plugins, packs, conditionals, profiles.`,
        configPath,
      );
    }
  }

  if (!("version" in raw)) {
    throw new ConfigError('Missing required field "version". Set `version: 1`.', configPath);
  }

  if (raw["version"] !== SUPPORTED_CONFIG_VERSION) {
    throw new ConfigError(
      `Unsupported config version ${JSON.stringify(raw["version"])}. Only version ${SUPPORTED_CONFIG_VERSION} is supported.`,
      configPath,
    );
  }

  if (!("rules" in raw)) {
    throw new ConfigError(
      'Missing required field "rules". Use an empty mapping (`rules: {}`) if no rules are configured yet.',
      configPath,
    );
  }

  validateRuleMapping(raw["rules"], "rules", configPath, true);

  if ("include" in raw) {
    assertStringArray(raw["include"], "include", configPath);
  }
  if ("exclude" in raw) {
    assertStringArray(raw["exclude"], "exclude", configPath);
  }
  if ("languages" in raw) {
    if (!isPlainObject(raw["languages"])) {
      throw new ConfigError(
        '"languages" must be a mapping of language id to settings.',
        configPath,
      );
    }
  }

  if ("baseline" in raw) {
    const baseline = raw["baseline"];
    if (typeof baseline !== "string" || baseline.trim().length === 0) {
      throw new ConfigError('"baseline" must be a non-empty string path when present.', configPath);
    }
  }

  if ("suppressions" in raw) {
    const suppressions = raw["suppressions"];
    if (!Array.isArray(suppressions)) {
      throw new ConfigError('"suppressions" must be an array.', configPath);
    }
    for (let i = 0; i < suppressions.length; i += 1) {
      const entry = suppressions[i];
      if (!isPlainObject(entry)) {
        throw new ConfigError(
          `"suppressions[${i}]" must be a mapping with rule and reason.`,
          configPath,
        );
      }
      for (const key of Object.keys(entry)) {
        if (key !== "rule" && key !== "reason" && key !== "paths" && key !== "expires") {
          throw new ConfigError(
            `"suppressions[${i}]" has unknown key "${key}". Allowed keys: rule, reason, paths, expires.`,
            configPath,
          );
        }
      }
      if (typeof entry["rule"] !== "string" || entry["rule"].trim().length === 0) {
        throw new ConfigError(`"suppressions[${i}].rule" must be a non-empty string.`, configPath);
      }
      if (typeof entry["reason"] !== "string" || entry["reason"].trim().length === 0) {
        throw new ConfigError(
          `"suppressions[${i}].reason" is required and must be a non-empty explanation.`,
          configPath,
        );
      }
      if ("paths" in entry) {
        assertStringArray(entry["paths"], `suppressions[${i}].paths`, configPath);
      }
      if ("expires" in entry) {
        const expires = entry["expires"];
        if (typeof expires !== "string" || expires.trim().length === 0) {
          throw new ConfigError(
            `"suppressions[${i}].expires" must be a non-empty YYYY-MM-DD date string when set.`,
            configPath,
          );
        }
        const trimmed = expires.trim();
        if (!/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
          throw new ConfigError(
            `"suppressions[${i}].expires" must use YYYY-MM-DD format.`,
            configPath,
          );
        }
        const [yearText, monthText, dayText] = trimmed.split("-");
        const year = Number(yearText);
        const month = Number(monthText);
        const day = Number(dayText);
        const probe = new Date(Date.UTC(year, month - 1, day));
        if (
          probe.getUTCFullYear() !== year ||
          probe.getUTCMonth() !== month - 1 ||
          probe.getUTCDate() !== day
        ) {
          throw new ConfigError(
            `"suppressions[${i}].expires" is not a valid calendar date.`,
            configPath,
          );
        }
      }
    }
  }

  if ("plugins" in raw) {
    assertStringArray(raw["plugins"], "plugins", configPath);
    for (let i = 0; i < (raw["plugins"] as string[]).length; i += 1) {
      const entry = (raw["plugins"] as string[])[i];
      if (entry === undefined || entry.trim().length === 0) {
        throw new ConfigError(`"plugins[${i}]" must be a non-empty string.`, configPath);
      }
    }
  }

  if ("packs" in raw) {
    assertStringArray(raw["packs"], "packs", configPath);
    for (let i = 0; i < (raw["packs"] as string[]).length; i += 1) {
      const entry = (raw["packs"] as string[])[i];
      if (entry === undefined || entry.trim().length === 0) {
        throw new ConfigError(`"packs[${i}]" must be a non-empty string.`, configPath);
      }
    }
  }

  if ("conditionals" in raw) {
    const conditionals = raw["conditionals"];
    if (!Array.isArray(conditionals)) {
      throw new ConfigError('"conditionals" must be an array.', configPath);
    }
    for (let i = 0; i < conditionals.length; i += 1) {
      const entry = conditionals[i];
      if (!isPlainObject(entry)) {
        throw new ConfigError(
          `"conditionals[${i}]" must be a mapping with when and rules.`,
          configPath,
        );
      }
      for (const key of Object.keys(entry)) {
        if (key !== "when" && key !== "rules") {
          throw new ConfigError(
            `"conditionals[${i}]" has unknown key "${key}". Allowed keys: when, rules.`,
            configPath,
          );
        }
      }
      if (!("when" in entry) || !isPlainObject(entry["when"])) {
        throw new ConfigError(
          `"conditionals[${i}].when" must be a mapping with paths and/or env.`,
          configPath,
        );
      }
      const when = entry["when"] as Record<string, unknown>;
      for (const key of Object.keys(when)) {
        if (key !== "paths" && key !== "env") {
          throw new ConfigError(
            `"conditionals[${i}].when" has unknown key "${key}". Allowed keys: paths, env.`,
            configPath,
          );
        }
      }
      const hasPaths = "paths" in when;
      const hasEnv = "env" in when;
      if (!hasPaths && !hasEnv) {
        throw new ConfigError(
          `"conditionals[${i}].when" must include paths and/or env.`,
          configPath,
        );
      }
      if (hasPaths) {
        assertStringArray(when["paths"], `conditionals[${i}].when.paths`, configPath);
        if ((when["paths"] as string[]).length === 0) {
          throw new ConfigError(
            `"conditionals[${i}].when.paths" must be a non-empty array when set.`,
            configPath,
          );
        }
      }
      if (hasEnv) {
        if (!isPlainObject(when["env"])) {
          throw new ConfigError(
            `"conditionals[${i}].when.env" must be a mapping of name to string value.`,
            configPath,
          );
        }
        const env = when["env"] as Record<string, unknown>;
        if (Object.keys(env).length === 0) {
          throw new ConfigError(
            `"conditionals[${i}].when.env" must be a non-empty mapping when set.`,
            configPath,
          );
        }
        for (const [envKey, envValue] of Object.entries(env)) {
          if (envKey.trim().length === 0) {
            throw new ConfigError(
              `"conditionals[${i}].when.env" keys must be non-empty strings.`,
              configPath,
            );
          }
          if (typeof envValue !== "string") {
            throw new ConfigError(
              `"conditionals[${i}].when.env.${envKey}" must be a string.`,
              configPath,
            );
          }
        }
      }
      if (!("rules" in entry)) {
        throw new ConfigError(`"conditionals[${i}].rules" is required.`, configPath);
      }
      validateRuleMapping(entry["rules"], `conditionals[${i}].rules`, configPath, false);
    }
  }

  if ("profiles" in raw) {
    if (!isPlainObject(raw["profiles"])) {
      throw new ConfigError(
        '"profiles" must be a mapping of profile name to profile definition.',
        configPath,
      );
    }
    for (const [name, profile] of Object.entries(raw["profiles"] as Record<string, unknown>)) {
      if (name.trim().length === 0) {
        throw new ConfigError("Profile names must be non-empty strings.", configPath);
      }
      if (!isPlainObject(profile)) {
        throw new ConfigError(`"profiles.${name}" must be a mapping with rules.`, configPath);
      }
      for (const key of Object.keys(profile)) {
        if (key !== "rules") {
          throw new ConfigError(
            `"profiles.${name}" has unknown key "${key}". Allowed keys: rules.`,
            configPath,
          );
        }
      }
      if (!("rules" in profile)) {
        throw new ConfigError(`"profiles.${name}.rules" is required.`, configPath);
      }
      validateRuleMapping(profile["rules"], `profiles.${name}.rules`, configPath, false);
    }
  }

  return raw;
}
