import { access } from "node:fs/promises";
import path from "node:path";
import { DEFAULT_CONFIG_FILENAME } from "./defaults.js";
import type { ConfigLayer } from "./merge.js";
import { loadConfigFile } from "./load-file.js";

async function pathExists(filePath: string): Promise<boolean> {
  try {
    await access(filePath);
    return true;
  } catch {
    return false;
  }
}

/**
 * Walk from `startDir` up to `rootDir` (inclusive) and load every `.axiomlet.yml`.
 * Returns layers ordered root-first (shallow → deep).
 */
export async function loadConfigLayersForDirectory(
  repositoryRoot: string,
  startDir: string,
  filename: string = DEFAULT_CONFIG_FILENAME,
): Promise<ConfigLayer[]> {
  const root = path.resolve(repositoryRoot);
  let current = path.resolve(startDir);
  if (!isPathInsideOrEqual(current, root)) {
    current = root;
  }

  const deepestFirst: ConfigLayer[] = [];
  for (;;) {
    const candidate = path.join(current, filename);
    if (await pathExists(candidate)) {
      const relativeDirectory =
        current === root ? "" : path.relative(root, current).replaceAll("\\", "/");
      const loaded = await loadConfigFile(candidate);
      deepestFirst.push({
        configPath: candidate,
        directory: current,
        relativeDirectory,
        config: loaded.config,
        disabledRules: loaded.disabledRules,
      });
    }
    if (current === root) {
      break;
    }
    const parent = path.dirname(current);
    if (parent === current || !isPathInsideOrEqual(parent, root)) {
      break;
    }
    current = parent;
  }

  return deepestFirst.reverse();
}

/**
 * Resolve the root-first config layer chain for a repository-relative file path.
 */
export async function loadConfigLayersForFile(
  repositoryRoot: string,
  filePath: string,
  filename: string = DEFAULT_CONFIG_FILENAME,
): Promise<ConfigLayer[]> {
  const absoluteFile = path.resolve(repositoryRoot, filePath);
  const startDir = path.dirname(absoluteFile);
  return loadConfigLayersForDirectory(repositoryRoot, startDir, filename);
}

/**
 * Nearest (deepest) config directory key for partitioning change-set files.
 * Uses the last layer's relativeDirectory, or "" when only root applies.
 */
export function nearestConfigKey(layers: readonly ConfigLayer[]): string {
  if (layers.length === 0) {
    return "";
  }
  return layers[layers.length - 1]!.relativeDirectory;
}

function isPathInsideOrEqual(candidate: string, root: string): boolean {
  const relative = path.relative(root, candidate);
  return relative === "" || (!relative.startsWith("..") && !path.isAbsolute(relative));
}
