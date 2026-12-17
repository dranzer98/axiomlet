import { readFile } from "node:fs/promises";
import { parse as parseYaml } from "yaml";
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
 * Read, parse, validate, and normalize a single config file path.
 */
export async function loadConfigFile(configPath: string): Promise<LoadedConfigFile> {
  let text: string;
  try {
    text = await readFile(configPath, "utf8");
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    throw new ConfigError(`Failed to read configuration file: ${detail}`, configPath);
  }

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
