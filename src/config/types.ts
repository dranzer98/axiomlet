/**
 * Configuration types for `.axiomlet.yml`.
 */

import type { SuppressionConfig } from "../adoption/types.js";
import type { Severity } from "../core/types.js";

export interface RuleConfig {
  /** When omitted, rules supply defaultSeverity at evaluation time (M4). */
  severity?: Severity;
  options?: unknown;
}

/**
 * Predicate for a conditional policy entry.
 * At least one of `paths` or `env` must be present after normalization.
 */
export interface ConditionalWhen {
  /** Activate when any active change-set path matches one of these globs. */
  paths?: string[];
  /**
   * Activate when each listed environment variable equals the given string
   * (read from the process environment at check time).
   */
  env?: Record<string, string>;
}

/**
 * Additive conditional rule overlay. Matched entries merge into `rules`.
 */
export interface ConditionalPolicy {
  when: ConditionalWhen;
  rules: Record<string, RuleConfig>;
}

/**
 * Named rule overlay selected with `--profile <name>`.
 */
export interface ProfileDefinition {
  rules: Record<string, RuleConfig>;
}

/**
 * Normalized Axiomlet configuration (version 1).
 */
export interface AxiomletConfig {
  version: 1;
  rules: Record<string, RuleConfig>;
  /** Optional glob patterns limiting which changed paths are considered. */
  include: string[];
  /** Optional glob patterns excluding changed paths. */
  exclude: string[];
  /** Language-specific settings; opaque until analyzers consume them (M3+). */
  languages: Record<string, unknown>;
  /**
   * Config-level suppressions / exceptions. Each entry requires a non-empty reason.
   * Optional `expires` (`YYYY-MM-DD`) stops matching after that UTC calendar day.
   */
  suppressions: SuppressionConfig[];
  /**
   * Optional repository-relative path to a baseline file (default when updating:
   * `.axiomlet-baseline.json`). Empty string means no baseline configured.
   */
  baseline: string;
  /**
   * Plugin module specifiers (repository-relative paths, absolute paths, or
   * locally installed package names). Loaded from disk only; no network fetch.
   */
  plugins: string[];
  /**
   * Policy pack specifiers (repository-relative paths, directories, or locally
   * installed package names). Expanded before evaluation; no network fetch.
   */
  packs: string[];
  /**
   * Optional conditional rule overlays. Matched entries merge into `rules`
   * after packs and before evaluation (additive within `version: 1`).
   */
  conditionals: ConditionalPolicy[];
  /**
   * Optional named profiles. Selected with CLI `--profile` (additive within
   * `version: 1`).
   */
  profiles: Record<string, ProfileDefinition>;
}

export interface LoadConfigResult {
  /** Absolute path to the loaded config file. */
  configPath: string;
  /** Absolute repository / project root used for discovery. */
  rootDir: string;
  config: AxiomletConfig;
}
