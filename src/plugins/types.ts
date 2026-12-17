import type { LanguageAnalyzer } from "../analyzers/types.js";
import type { Rule } from "../core/types.js";

/** Supported plugin API version (bump only on breaking contract changes). */
export const PLUGIN_API_VERSION = 1 as const;

/**
 * Stable local plugin module contract.
 * Plugins are loaded from the filesystem (path or local node_modules).
 * Evaluation never fetches packages from the network.
 */
export interface AxiomletPlugin {
  /** Must equal {@link PLUGIN_API_VERSION}. */
  pluginApiVersion: typeof PLUGIN_API_VERSION;
  /** Optional custom policy rules. */
  rules?: readonly Rule[];
  /** Optional language analyzers. */
  analyzers?: readonly LanguageAnalyzer[];
}

export interface LoadedPlugins {
  /** Absolute paths of plugin modules that were loaded (sorted). */
  modulePaths: string[];
  rules: Rule[];
  analyzers: LanguageAnalyzer[];
}
