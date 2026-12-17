import { access } from "node:fs/promises";
import path from "node:path";
import { DEFAULT_CONFIG_FILENAME } from "./defaults.js";
import { ConfigError } from "./errors.js";
import { loadConfigFile } from "./load-file.js";
import type { LoadConfigResult } from "./types.js";

async function pathExists(filePath: string): Promise<boolean> {
  try {
    await access(filePath);
    return true;
  } catch {
    return false;
  }
}

/**
 * Walk from startDir toward filesystem root looking for `.axiomlet.yml`.
 * Returns the directory containing the file, or undefined.
 */
export async function findConfigDirectory(
  startDir: string,
  filename: string = DEFAULT_CONFIG_FILENAME,
): Promise<string | undefined> {
  let current = path.resolve(startDir);

  for (;;) {
    const candidate = path.join(current, filename);
    if (await pathExists(candidate)) {
      return current;
    }
    const parent = path.dirname(current);
    if (parent === current) {
      return undefined;
    }
    current = parent;
  }
}

export interface LoadConfigOptions {
  /** Directory to start discovery from (default: process.cwd()). */
  cwd?: string;
  /**
   * When set (e.g. Git toplevel), prefer this root for the config file
   * before walking parents from cwd.
   */
  rootDir?: string;
  /** Override config filename (tests). */
  filename?: string;
}

/**
 * Locate, parse, validate, and normalize `.axiomlet.yml`.
 * Discovers a single root config (does not merge nested package configs).
 * Nested merging is handled by the check pipeline via resolve-layers.
 */
export async function loadConfig(options: LoadConfigOptions = {}): Promise<LoadConfigResult> {
  const cwd = path.resolve(options.cwd ?? process.cwd());
  const filename = options.filename ?? DEFAULT_CONFIG_FILENAME;

  let rootDir: string | undefined;

  if (options.rootDir !== undefined) {
    const preferred = path.resolve(options.rootDir);
    const preferredPath = path.join(preferred, filename);
    if (await pathExists(preferredPath)) {
      rootDir = preferred;
    }
  }

  if (rootDir === undefined) {
    rootDir = await findConfigDirectory(cwd, filename);
  }

  if (rootDir === undefined) {
    throw new ConfigError(
      `No ${filename} found. Run \`axiomlet init\` to scaffold one at the repository root, or create ${filename} manually (see docs/configuration.md).`,
    );
  }

  const configPath = path.join(rootDir, filename);
  const loaded = await loadConfigFile(configPath);

  return { configPath, rootDir, config: loaded.config };
}
