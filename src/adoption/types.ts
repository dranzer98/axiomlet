import type { SourceLocation } from "../core/types.js";

/**
 * Config-level suppression / exception. A non-empty `reason` is always required.
 */
export interface SuppressionConfig {
  /** Rule id to suppress. */
  rule: string;
  /** Required human explanation for why this exception exists. */
  reason: string;
  /**
   * Optional path globs (repository-relative). When empty/omitted, the suppression
   * applies to all paths for the rule.
   */
  paths: string[];
  /**
   * Optional inclusive end date (`YYYY-MM-DD`, UTC calendar day).
   * When set and the as-of date is after this value, the suppression no longer matches.
   */
  expires?: string;
}

/**
 * One entry stored in a baseline file (structured; identity recomputed on load).
 */
export interface BaselineFinding {
  ruleId: string;
  filePath: string;
  message: string;
  location?: SourceLocation;
}

/**
 * Deterministic baseline document. No timestamps (would break bit-stable regen).
 */
export interface BaselineDocument {
  version: 1;
  findings: BaselineFinding[];
}

export const BASELINE_VERSION = 1 as const;
export const DEFAULT_BASELINE_FILENAME = ".axiomlet-baseline.json";
