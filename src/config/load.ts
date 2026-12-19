import path from "node:path";
import type { FileContentProvider } from "../git/content.js";
import { pathExists } from "../shared/repo-files.js";
import { DEFAULT_CONFIG_FILENAME } from "./defaults.js";
import { ConfigError } from "./errors.js";
import { loadConfigFile } from "./load-file.js";
import type { LoadConfigResult } from "./types.js";

async function snapshotPathExists(
  content: FileContentProvider,
  absolutePath: string,
): Promise<boolean> {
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
 * Walk from startDir toward filesystem root looking for `.axiomlet.yml`.
 * Returns the directory containing the file, or undefined.
 * When `content` is set, discovery uses the selected snapshot inside the repository root.
 */
export async function findConfigDirectory(
  startDir: string,
  filename: string = DEFAULT_CONFIG_FILENAME,
  content?: FileContentProvider,
): Promise<string | undefined> {
  let current = path.resolve(startDir);
  const stopAt = content !== undefined ? path.resolve(content.repositoryRoot) : undefined;

  for (;;) {
    const candidate = path.join(current, filename);
    const exists =
      content !== undefined
        ? await snapshotPathExists(content, candidate)
        : await pathExists(candidate);
    if (exists) {
      return current;
    }
    if (stopAt !== undefined && current === stopAt) {
      return undefined;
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
  /**
   * When set, load `.axiomlet.yml` from this snapshot (index / HEAD / revision /
   * working tree) instead of always reading the working-tree file on disk.
   */
  content?: FileContentProvider;
  /**
   * Explicit root config file path. When set, discovery is skipped.
   * On working-tree checks this file is read from disk. When `content` is a
   * `--staged` or `--base` snapshot and the path is inside the repository,
   * bytes come from that snapshot and a missing file fails closed.
   * Nested configs still use `content`.
   */
  configPath?: string;
}

function repositoryRelativeIfInside(
  repositoryRoot: string,
  absolutePath: string,
): string | undefined {
  const relative = path
    .relative(path.resolve(repositoryRoot), path.resolve(absolutePath))
    .replaceAll("\\", "/");
  if (
    relative.length === 0 ||
    relative === "." ||
    relative.startsWith("..") ||
    path.isAbsolute(relative)
  ) {
    return undefined;
  }
  return relative;
}

/** True when `--config` should be read from a Git snapshot rather than disk. */
export function explicitConfigUsesSnapshot(
  content: FileContentProvider | undefined,
  repositoryRoot: string,
  absoluteConfigPath: string,
): boolean {
  if (content === undefined) {
    return false;
  }
  if (content.source === "working-tree") {
    return false;
  }
  return repositoryRelativeIfInside(repositoryRoot, absoluteConfigPath) !== undefined;
}

/**
 * Locate, parse, validate, and normalize `.axiomlet.yml`.
 * Discovers a single root config (does not merge nested package configs).
 * Nested merging is handled by the check pipeline via resolve-layers.
 */
export async function loadConfig(options: LoadConfigOptions = {}): Promise<LoadConfigResult> {
  const cwd = path.resolve(options.cwd ?? process.cwd());
  const filename = options.filename ?? DEFAULT_CONFIG_FILENAME;
  const content = options.content;

  if (options.configPath !== undefined) {
    const configPath = path.resolve(cwd, options.configPath);
    const snapshotRoot = content?.repositoryRoot ?? options.rootDir ?? cwd;
    if (explicitConfigUsesSnapshot(content, snapshotRoot, configPath) && content !== undefined) {
      const relative = repositoryRelativeIfInside(content.repositoryRoot, configPath);
      if (relative === undefined || !(await content.exists(relative))) {
        const snapshotLabel = content.revision ?? content.source;
        throw new ConfigError(
          `Config file not found in the ${snapshotLabel} snapshot: ${relative ?? configPath}`,
          configPath,
        );
      }
      const loaded = await loadConfigFile(configPath, content);
      return { configPath, rootDir: path.dirname(configPath), config: loaded.config };
    }
    if (!(await pathExists(configPath))) {
      throw new ConfigError(`Config file not found: ${configPath}`, configPath);
    }
    const loaded = await loadConfigFile(configPath);
    return { configPath, rootDir: path.dirname(configPath), config: loaded.config };
  }

  let rootDir: string | undefined;

  if (options.rootDir !== undefined) {
    const preferred = path.resolve(options.rootDir);
    const preferredPath = path.join(preferred, filename);
    const exists =
      content !== undefined
        ? await snapshotPathExists(content, preferredPath)
        : await pathExists(preferredPath);
    if (exists) {
      rootDir = preferred;
    }
  }

  if (rootDir === undefined) {
    rootDir = await findConfigDirectory(cwd, filename, content);
  }

  if (rootDir === undefined) {
    const snapshotHint =
      content !== undefined && content.source !== "working-tree"
        ? ` Looked in the ${content.revision ?? content.source} snapshot.`
        : "";
    throw new ConfigError(
      `No ${filename} found.${snapshotHint} Run \`axiomlet init\` to scaffold one at the repository root, or create ${filename} manually (see docs/configuration.md).`,
    );
  }

  const configPath = path.join(rootDir, filename);
  const loaded = await loadConfigFile(configPath, content);

  return { configPath, rootDir, config: loaded.config };
}
