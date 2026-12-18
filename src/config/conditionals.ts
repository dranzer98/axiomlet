import type { ChangeSet } from "../core/types.js";
import { matchAnyGlob } from "../shared/glob.js";
import { ConfigError } from "./errors.js";
import { mergeConfigs } from "./merge.js";
import type { AxiomletConfig, ConditionalWhen, ProfileDefinition, RuleConfig } from "./types.js";

function isActiveChange(kind: string): boolean {
  return kind === "added" || kind === "modified" || kind === "renamed";
}

/**
 * True when a conditional `when` clause matches the change set and env snapshot.
 */
export function conditionalWhenMatches(
  when: ConditionalWhen,
  changeSet: ChangeSet,
  env: NodeJS.ProcessEnv | Record<string, string | undefined>,
): boolean {
  const hasPaths = when.paths !== undefined && when.paths.length > 0;
  const hasEnv = when.env !== undefined && Object.keys(when.env).length > 0;
  if (!hasPaths && !hasEnv) {
    return false;
  }

  if (hasPaths) {
    const activePaths = changeSet.files
      .filter((file) => isActiveChange(file.kind))
      .map((file) => file.path.replaceAll("\\", "/"));
    const pathHit = activePaths.some((filePath) => matchAnyGlob(when.paths!, filePath));
    if (!pathHit) {
      return false;
    }
  }

  if (hasEnv) {
    for (const [key, expected] of Object.entries(when.env!).sort(([a], [b]) =>
      a.localeCompare(b),
    )) {
      const actual = env[key];
      if (actual !== expected) {
        return false;
      }
    }
  }

  return true;
}

function overlayFromRules(rules: Record<string, RuleConfig>): AxiomletConfig {
  return {
    version: 1,
    rules: { ...rules },
    include: [],
    exclude: [],
    languages: {},
    suppressions: [],
    baseline: "",
    plugins: [],
    packs: [],
    conditionals: [],
    profiles: {},
  };
}

/**
 * Merge named profiles into a config. Unknown profile names throw ConfigError.
 * Profiles apply left-to-right; later profiles win on rule id conflicts.
 */
export function applySelectedProfiles(
  config: AxiomletConfig,
  profileNames: readonly string[],
): AxiomletConfig {
  if (profileNames.length === 0) {
    return config;
  }

  let merged = config;
  for (const name of profileNames) {
    const profile: ProfileDefinition | undefined = config.profiles[name];
    if (profile === undefined) {
      const known = Object.keys(config.profiles).sort((a, b) => a.localeCompare(b));
      throw new ConfigError(
        known.length === 0
          ? `Unknown profile "${name}". No profiles are defined in configuration.`
          : `Unknown profile "${name}". Known profiles: ${known.join(", ")}.`,
      );
    }
    merged = mergeConfigs(merged, overlayFromRules(profile.rules));
  }
  // Preserve profile catalog and conditionals from the original config object
  // (mergeConfigs already concatenates them from base; overlays are empty).
  return {
    ...merged,
    profiles: { ...config.profiles },
    conditionals: [...config.conditionals],
  };
}

/**
 * Merge rules from matching conditionals into the config (left-to-right).
 */
export function applyMatchingConditionals(
  config: AxiomletConfig,
  changeSet: ChangeSet,
  env: NodeJS.ProcessEnv | Record<string, string | undefined> = process.env,
): AxiomletConfig {
  if (config.conditionals.length === 0) {
    return config;
  }

  let merged = config;
  for (const conditional of config.conditionals) {
    if (conditionalWhenMatches(conditional.when, changeSet, env)) {
      merged = mergeConfigs(merged, overlayFromRules(conditional.rules));
    }
  }

  return {
    ...merged,
    profiles: { ...config.profiles },
    conditionals: [...config.conditionals],
  };
}
