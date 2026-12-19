import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import type { LanguageAnalyzer } from "../analyzers/types.js";
import type { Rule } from "../core/types.js";
import { isInsideRepository } from "../shared/confine-path.js";
import { pathExists } from "../shared/repo-files.js";
import { extractPluginExport } from "./validate.js";
import type { LoadedPlugins } from "./types.js";

/**
 * Resolve a plugin specifier to an absolute filesystem path.
 * Relative paths are resolved against `baseDir` (config directory or repository root).
 * Bare package names resolve via Node from `repositoryRoot` (local node_modules only).
 */
export function isPackagePluginSpecifier(specifier: string): boolean {
  const trimmed = specifier.trim();
  return !(
    trimmed.startsWith(".") ||
    trimmed.startsWith("/") ||
    path.isAbsolute(trimmed) ||
    trimmed.startsWith("file:")
  );
}

export function resolvePluginPath(
  specifier: string,
  baseDir: string,
  repositoryRoot: string,
): string {
  const trimmed = specifier.trim();
  if (trimmed.length === 0) {
    throw new Error("Plugin path must be a non-empty string.");
  }

  if (
    trimmed.startsWith(".") ||
    trimmed.startsWith("/") ||
    path.isAbsolute(trimmed) ||
    trimmed.startsWith("file:")
  ) {
    const resolved = trimmed.startsWith("file:")
      ? path.resolve(fileURLToPathSafe(trimmed))
      : path.resolve(baseDir, trimmed);
    const relativeSpecifier = trimmed.startsWith(".") || trimmed.startsWith("file:./");
    if (relativeSpecifier && !isInsideRepository(repositoryRoot, resolved)) {
      throw new Error(
        `Plugin path "${trimmed}" escapes the repository. Relative plugin paths must stay inside the repository root.`,
      );
    }
    return resolved;
  }

  try {
    const require = createRequire(path.join(repositoryRoot, "package.json"));
    return require.resolve(trimmed);
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    throw new Error(
      `Unable to resolve plugin package "${trimmed}" from ${repositoryRoot} (local install required): ${detail}`,
      { cause: error },
    );
  }
}

function fileURLToPathSafe(fileUrl: string): string {
  return fileURLToPath(fileUrl);
}

/**
 * Load plugin modules from resolved absolute paths (deduped, sorted).
 * Throws on I/O, shape, or duplicate id errors.
 */
export async function loadPluginsFromPaths(
  absolutePaths: readonly string[],
  options: {
    /** Existing rule ids that must not be redefined (e.g. builtins). */
    reservedRuleIds?: ReadonlySet<string>;
    /** Existing analyzer ids that must not be redefined. */
    reservedAnalyzerIds?: ReadonlySet<string>;
  } = {},
): Promise<LoadedPlugins> {
  const uniquePaths = [...new Set(absolutePaths.map((entry) => path.resolve(entry)))].sort((a, b) =>
    a.localeCompare(b),
  );

  const rules: Rule[] = [];
  const analyzers: LanguageAnalyzer[] = [];
  const seenRuleIds = new Set<string>(options.reservedRuleIds ?? []);
  const seenAnalyzerIds = new Set<string>(options.reservedAnalyzerIds ?? []);
  const modulePaths: string[] = [];

  for (const absolutePath of uniquePaths) {
    if (!(await pathExists(absolutePath))) {
      throw new Error(`Plugin module not found: ${absolutePath}`);
    }

    let namespace: unknown;
    try {
      namespace = await import(pathToFileURL(absolutePath).href);
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error);
      throw new Error(`Failed to import plugin "${absolutePath}": ${detail}`, { cause: error });
    }

    const plugin = extractPluginExport(namespace, absolutePath);
    for (const rule of plugin.rules ?? []) {
      if (seenRuleIds.has(rule.id)) {
        throw new Error(
          `Plugin "${absolutePath}" redefines rule id "${rule.id}" (ids must be unique across builtins and plugins).`,
        );
      }
      seenRuleIds.add(rule.id);
      rules.push(rule);
    }
    for (const analyzer of plugin.analyzers ?? []) {
      if (seenAnalyzerIds.has(analyzer.id)) {
        throw new Error(
          `Plugin "${absolutePath}" redefines analyzer id "${analyzer.id}" (ids must be unique across builtins and plugins).`,
        );
      }
      seenAnalyzerIds.add(analyzer.id);
      analyzers.push(analyzer);
    }
    modulePaths.push(absolutePath);
  }

  rules.sort((a, b) => a.id.localeCompare(b.id));
  analyzers.sort((a, b) => a.id.localeCompare(b.id));

  return { modulePaths, rules, analyzers };
}

/**
 * Resolve and load plugins listed in config.
 * Specifiers are resolved relative to `baseDir` (typically the repository root for
 * repo-relative paths) unless absolute.
 */
export async function loadConfiguredPlugins(options: {
  specifiers: readonly string[];
  baseDir: string;
  repositoryRoot: string;
  reservedRuleIds?: ReadonlySet<string>;
  reservedAnalyzerIds?: ReadonlySet<string>;
}): Promise<LoadedPlugins> {
  const absolutePaths = options.specifiers.map((specifier) =>
    resolvePluginPath(specifier, options.baseDir, options.repositoryRoot),
  );
  return loadPluginsFromPaths(absolutePaths, {
    ...(options.reservedRuleIds !== undefined ? { reservedRuleIds: options.reservedRuleIds } : {}),
    ...(options.reservedAnalyzerIds !== undefined
      ? { reservedAnalyzerIds: options.reservedAnalyzerIds }
      : {}),
  });
}
