import path from "node:path";
import type { FileContentProvider } from "../git/content.js";
import { pathExists } from "../shared/repo-files.js";
import { DEFAULT_CONFIG_FILENAME } from "./defaults.js";
import type { ConfigLayer } from "./merge.js";
import { loadConfigFile } from "./load-file.js";
import type { AxiomletConfig } from "./types.js";

/** Root layer override used when `--config` names an explicit trusted path. */
export interface RootConfigOverride {
  configPath: string;
  config: AxiomletConfig;
  disabledRules: string[];
}

async function layerConfigExists(
  absolutePath: string,
  content?: FileContentProvider,
): Promise<boolean> {
  if (content === undefined) {
    return pathExists(absolutePath);
  }
  const relative = path.relative(content.repositoryRoot, path.resolve(absolutePath));
  if (relative.startsWith("..") || path.isAbsolute(relative)) {
    return false;
  }
  const normalized = relative.replaceAll("\\", "/");
  if (normalized.length === 0) {
    return false;
  }
  return content.exists(normalized);
}

/**
 * Walk from `startDir` up to `rootDir` (inclusive) and load every `.axiomlet.yml`.
 * Returns layers ordered root-first (shallow → deep).
 * When `content` is set, nested and root configs are read from the selected snapshot.
 */
export async function loadConfigLayersForDirectory(
  repositoryRoot: string,
  startDir: string,
  filename: string = DEFAULT_CONFIG_FILENAME,
  content?: FileContentProvider,
  rootOverride?: RootConfigOverride,
): Promise<ConfigLayer[]> {
  const root = path.resolve(repositoryRoot);
  let current = path.resolve(startDir);
  if (!isPathInsideOrEqual(current, root)) {
    current = root;
  }

  const deepestFirst: ConfigLayer[] = [];
  for (;;) {
    if (current === root && rootOverride !== undefined) {
      deepestFirst.push({
        configPath: rootOverride.configPath,
        directory: root,
        relativeDirectory: "",
        config: rootOverride.config,
        disabledRules: rootOverride.disabledRules,
      });
    } else {
      const candidate = path.join(current, filename);
      if (await layerConfigExists(candidate, content)) {
        const relativeDirectory =
          current === root ? "" : path.relative(root, current).replaceAll("\\", "/");
        const loaded = await loadConfigFile(candidate, content);
        deepestFirst.push({
          configPath: candidate,
          directory: current,
          relativeDirectory,
          config: loaded.config,
          disabledRules: loaded.disabledRules,
        });
      }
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
  content?: FileContentProvider,
  rootOverride?: RootConfigOverride,
): Promise<ConfigLayer[]> {
  const absoluteFile = path.resolve(repositoryRoot, filePath);
  const startDir = path.dirname(absoluteFile);
  return loadConfigLayersForDirectory(repositoryRoot, startDir, filename, content, rootOverride);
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
