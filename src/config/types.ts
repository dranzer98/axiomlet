/**
 * Configuration types (loading/validation in Milestone 2).
 */

import type { Severity } from "../core/types.js";

export interface RuleConfig {
  severity?: Severity;
  options?: unknown;
}

export interface AxiomletConfig {
  version: number;
  rules: Record<string, RuleConfig>;
}
