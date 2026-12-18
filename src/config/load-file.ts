import { readFile } from "node:fs/promises";
import path from "node:path";
import { parse as parseYaml } from "yaml";
import type { FileContentProvider } from "../git/content.js";
import { ConfigError } from "./errors.js";
import { normalizeConfigWithDisables } from "./normalize.js";
import type { AxiomletConfig } from "./types.js";
import { validateRawConfig } from "./validate.js";

export interface LoadedConfigFile {
  config: AxiomletConfig;
  /** Rule ids explicitly set to `false` in this file (disable inherited rules). */
  disabledRules: string[];
}

/**
 * Parse, validate, and normalize YAML config text already loaded from disk or a snapshot.
 */
export function parseConfigFileText(text: string, configPath: string): LoadedConfigFile {
  let raw: unknown;
  try {
    raw = parseYaml(text, { strict: true, uniqueKeys: true });
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    throw new ConfigError(`Invalid YAML: ${detail}`, configPath);
  }

  const validated = validateRawConfig(raw, configPath);
  return normalizeConfigWithDisables(validated);
}

/**
 * Read, parse, validate, and normalize a single config file path.
 * When `content` is provided, bytes come from the selected Git snapshot instead of disk.
 */
export async function loadConfigFile(
  configPath: string,
  content?: FileContentProvider,
): Promise<LoadedConfigFile> {
  let text: string;
  if (content !== undefined) {
    const absolute = path.resolve(configPath);
    const relative = path.relative(content.repositoryRoot, absolute).replaceAll("\\", "/");
    if (
      relative.length === 0 ||
      relative === "." ||
      relative.startsWith("..") ||
      path.isAbsolute(relative)
    ) {
      throw new ConfigError(
        `Failed to read configuration file: path is outside the repository root.`,
        configPath,
      );
    }
    const result = await content.readText(relative);
    if (!result.ok) {
      throw new ConfigError(`Failed to read configuration file: ${result.message}`, configPath);
    }
    text = result.content;
  } else {
    try {
      text = await readFile(configPath, "utf8");
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error);
      throw new ConfigError(`Failed to read configuration file: ${detail}`, configPath);
    }
  }

  return parseConfigFileText(text, configPath);
}
