import type { LanguageAnalyzer } from "../analyzers/types.js";
import type { Rule, Severity } from "../core/types.js";
import { PLUGIN_API_VERSION, type AxiomletPlugin } from "./types.js";

const SEVERITIES = new Set<Severity>(["error", "warning", "info"]);

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * Extract an {@link AxiomletPlugin} from a module namespace (default or named export).
 */
export function extractPluginExport(moduleNamespace: unknown, sourceLabel: string): AxiomletPlugin {
  if (!isPlainObject(moduleNamespace)) {
    throw new Error(`Plugin "${sourceLabel}" did not export an object module.`);
  }

  const candidate =
    "axiomletPlugin" in moduleNamespace
      ? moduleNamespace["axiomletPlugin"]
      : "default" in moduleNamespace
        ? moduleNamespace["default"]
        : moduleNamespace;

  if (!isPlainObject(candidate)) {
    throw new Error(
      `Plugin "${sourceLabel}" must export \`axiomletPlugin\` or a default object with pluginApiVersion.`,
    );
  }

  return validatePluginShape(candidate, sourceLabel);
}

export function validatePluginShape(
  raw: Record<string, unknown>,
  sourceLabel: string,
): AxiomletPlugin {
  if (raw["pluginApiVersion"] !== PLUGIN_API_VERSION) {
    throw new Error(
      `Plugin "${sourceLabel}" has unsupported pluginApiVersion ${JSON.stringify(raw["pluginApiVersion"])}. Expected ${PLUGIN_API_VERSION}.`,
    );
  }

  const rules: Rule[] = [];
  if ("rules" in raw && raw["rules"] !== undefined) {
    if (!Array.isArray(raw["rules"])) {
      throw new Error(`Plugin "${sourceLabel}" field "rules" must be an array when present.`);
    }
    for (let i = 0; i < raw["rules"].length; i += 1) {
      rules.push(validateRule(raw["rules"][i], `${sourceLabel} rules[${i}]`));
    }
  }

  const analyzers: LanguageAnalyzer[] = [];
  if ("analyzers" in raw && raw["analyzers"] !== undefined) {
    if (!Array.isArray(raw["analyzers"])) {
      throw new Error(`Plugin "${sourceLabel}" field "analyzers" must be an array when present.`);
    }
    for (let i = 0; i < raw["analyzers"].length; i += 1) {
      analyzers.push(validateAnalyzer(raw["analyzers"][i], `${sourceLabel} analyzers[${i}]`));
    }
  }

  if (rules.length === 0 && analyzers.length === 0) {
    throw new Error(`Plugin "${sourceLabel}" must provide at least one rule or analyzer.`);
  }

  return {
    pluginApiVersion: PLUGIN_API_VERSION,
    ...(rules.length > 0 ? { rules } : {}),
    ...(analyzers.length > 0 ? { analyzers } : {}),
  };
}

function validateRule(value: unknown, label: string): Rule {
  if (!isPlainObject(value)) {
    throw new Error(`${label} must be an object.`);
  }
  if (typeof value["id"] !== "string" || value["id"].trim().length === 0) {
    throw new Error(`${label}.id must be a non-empty string.`);
  }
  if (typeof value["description"] !== "string") {
    throw new Error(`${label}.description must be a string.`);
  }
  if (
    typeof value["defaultSeverity"] !== "string" ||
    !SEVERITIES.has(value["defaultSeverity"] as Severity)
  ) {
    throw new Error(`${label}.defaultSeverity must be one of: error, warning, info.`);
  }
  if (typeof value["validateOptions"] !== "function") {
    throw new Error(`${label}.validateOptions must be a function.`);
  }
  if (typeof value["evaluate"] !== "function") {
    throw new Error(`${label}.evaluate must be a function.`);
  }
  return value as unknown as Rule;
}

function validateAnalyzer(value: unknown, label: string): LanguageAnalyzer {
  if (!isPlainObject(value)) {
    throw new Error(`${label} must be an object.`);
  }
  if (typeof value["id"] !== "string" || value["id"].trim().length === 0) {
    throw new Error(`${label}.id must be a non-empty string.`);
  }
  if (!Array.isArray(value["extensions"]) || value["extensions"].length === 0) {
    throw new Error(`${label}.extensions must be a non-empty array of strings.`);
  }
  for (let i = 0; i < value["extensions"].length; i += 1) {
    if (typeof value["extensions"][i] !== "string") {
      throw new Error(`${label}.extensions[${i}] must be a string.`);
    }
  }
  if (typeof value["supports"] !== "function") {
    throw new Error(`${label}.supports must be a function.`);
  }
  if (typeof value["analyze"] !== "function") {
    throw new Error(`${label}.analyze must be a function.`);
  }
  return value as unknown as LanguageAnalyzer;
}
