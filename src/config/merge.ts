import type { SuppressionConfig } from "../adoption/types.js";
import type { AxiomletConfig, RuleConfig } from "./types.js";

/**
 * One loaded `.axiomlet.yml` layer (root or nested).
 * `disabledRules` are rule ids set to `false` in that file (disable inherited rules).
 */
export interface ConfigLayer {
  /** Absolute path to the config file. */
  configPath: string;
  /** Absolute directory containing the config file. */
  directory: string;
  /** Repository-relative directory ("" for repository root). */
  relativeDirectory: string;
  config: AxiomletConfig;
  disabledRules: string[];
}

/**
 * Merge two normalized configs. `overlay` wins for conflicts.
 *
 * Semantics (deterministic):
 * - `rules`: start from base; overlay entries replace by id; `disabledRules` remove ids
 * - `include`: overlay replaces when non-empty; otherwise base
 * - `exclude`: concatenation (base then overlay), de-duplicated in order
 * - `languages`: shallow merge, overlay keys win
 * - `suppressions`: concatenation (base then overlay)
 * - `baseline`: overlay when non-empty; otherwise base
 * - `plugins`: concatenation (base then overlay), de-duplicated in order
 * - `packs`: concatenation (base then overlay), de-duplicated in order
 * - `conditionals`: concatenation (base then overlay)
 * - `profiles`: shallow merge, overlay names win
 */
export function mergeConfigs(
  base: AxiomletConfig,
  overlay: AxiomletConfig,
  disabledRules: readonly string[] = [],
): AxiomletConfig {
  const rules: Record<string, RuleConfig> = { ...base.rules };
  for (const ruleId of disabledRules) {
    delete rules[ruleId];
  }
  for (const [ruleId, entry] of Object.entries(overlay.rules)) {
    rules[ruleId] = {
      options: entry.options ?? {},
      ...(entry.severity !== undefined ? { severity: entry.severity } : {}),
    };
  }

  const exclude = uniqueStrings([...base.exclude, ...overlay.exclude]);
  const include = overlay.include.length > 0 ? [...overlay.include] : [...base.include];
  const languages = { ...base.languages, ...overlay.languages };
  const suppressions: SuppressionConfig[] = [...base.suppressions, ...overlay.suppressions];
  const baseline = overlay.baseline.length > 0 ? overlay.baseline : base.baseline;
  const plugins = uniqueStrings([...base.plugins, ...overlay.plugins]);
  const packs = uniqueStrings([...base.packs, ...overlay.packs]);
  const conditionals = [...base.conditionals, ...overlay.conditionals];
  const profiles = { ...base.profiles, ...overlay.profiles };

  return {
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
  };
}

/**
 * Merge a root-first chain of layers into one effective config.
 * Layers must be ordered from repository root toward the nested package.
 */
export function mergeConfigLayers(layers: readonly ConfigLayer[]): AxiomletConfig {
  if (layers.length === 0) {
    throw new Error("mergeConfigLayers requires at least one config layer.");
  }
  let effective = layers[0]!.config;
  for (let i = 1; i < layers.length; i += 1) {
    const layer = layers[i]!;
    effective = mergeConfigs(effective, layer.config, layer.disabledRules);
  }
  return effective;
}

function uniqueStrings(values: readonly string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const value of values) {
    if (seen.has(value)) {
      continue;
    }
    seen.add(value);
    result.push(value);
  }
  return result;
}
