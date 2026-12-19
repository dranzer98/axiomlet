import { readFile, stat } from "node:fs/promises";
import { createRequire } from "node:module";
import path from "node:path";
import { ConfigError } from "../config/errors.js";
import type { FileContentProvider } from "../git/content.js";
import { isInsideRepository, toRepositoryRelativePath } from "../shared/confine-path.js";
import { pathExists } from "../shared/repo-files.js";

export interface ResolvePackOptions {
  /**
   * When set and not the working tree, resolve in-repo packs from this snapshot
   * instead of requiring the files to exist on disk.
   */
  content?: FileContentProvider;
  /**
   * When true, allow bare package-name packs on snapshot checks.
   * Working-tree checks always allow locally installed package packs.
   */
  allowPackageExtensions?: boolean;
}

function rejectNetworkSpecifier(specifier: string, label: string): void {
  const lower = specifier.toLowerCase();
  if (
    lower.startsWith("http:") ||
    lower.startsWith("https:") ||
    lower.startsWith("ftp:") ||
    lower.startsWith("git+") ||
    lower.includes("://")
  ) {
    throw new ConfigError(
      `${label} "${specifier}" looks like a remote URL. Policy packs load from the local filesystem only.`,
    );
  }
}

export function isPackagePackSpecifier(specifier: string): boolean {
  const trimmed = specifier.trim();
  return !(trimmed.startsWith(".") || trimmed.startsWith("/") || path.isAbsolute(trimmed));
}

function snapshotMode(content: FileContentProvider | undefined): content is FileContentProvider {
  return content !== undefined && content.source !== "working-tree";
}

function confineRelativePackPath(
  resolved: string,
  repositoryRoot: string,
  specifier: string,
  requireInside: boolean,
): string {
  if (!requireInside) {
    return resolved;
  }
  if (!isInsideRepository(repositoryRoot, resolved)) {
    throw new ConfigError(
      `Pack path "${specifier}" escapes the repository. Relative pack paths must stay inside the repository root.`,
    );
  }
  return resolved;
}

/**
 * Resolve a pack specifier to an absolute YAML file path.
 */
export async function resolvePackPath(
  specifier: string,
  baseDir: string,
  repositoryRoot: string,
  options: ResolvePackOptions = {},
): Promise<string> {
  const trimmed = specifier.trim();
  if (trimmed.length === 0) {
    throw new ConfigError("Pack path must be a non-empty string.");
  }
  rejectNetworkSpecifier(trimmed, "Pack");

  const content = options.content;
  const useSnapshot = snapshotMode(content);

  if (!isPackagePackSpecifier(trimmed)) {
    const resolved = path.resolve(baseDir, trimmed);
    const relativeSpecifier =
      trimmed.startsWith(".") || (!path.isAbsolute(trimmed) && !trimmed.startsWith("/"));
    const confined = confineRelativePackPath(
      resolved,
      repositoryRoot,
      trimmed,
      useSnapshot || relativeSpecifier,
    );
    if (useSnapshot) {
      if (!isInsideRepository(repositoryRoot, confined)) {
        throw new ConfigError(
          `Pack path "${trimmed}" is outside the repository, so it cannot be loaded from the trusted snapshot.`,
        );
      }
      return await resolveSnapshotPack(confined, content);
    }
    return await resolveFilesystemPack(confined);
  }

  if (useSnapshot && options.allowPackageExtensions !== true) {
    throw new ConfigError(
      `Pack package "${trimmed}" cannot be loaded from a Git snapshot. Install is candidate-controlled. Pass --allow-package-extensions to opt in, or vendor the pack YAML in the repository.`,
    );
  }

  // Bare package name: local node_modules only.
  let packageJsonPath: string;
  try {
    const require = createRequire(path.join(repositoryRoot, "package.json"));
    packageJsonPath = require.resolve(`${trimmed}/package.json`);
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    throw new ConfigError(
      `Unable to resolve pack package "${trimmed}" from ${repositoryRoot} (local install required): ${detail}`,
    );
  }

  const packageRoot = path.dirname(packageJsonPath);
  let packField: string | undefined;
  try {
    const raw = JSON.parse(await readFile(packageJsonPath, "utf8")) as {
      axiomletPack?: unknown;
    };
    if (typeof raw.axiomletPack === "string" && raw.axiomletPack.trim().length > 0) {
      packField = raw.axiomletPack.trim();
    }
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    throw new ConfigError(`Failed to read package.json for pack "${trimmed}": ${detail}`);
  }

  if (packField !== undefined) {
    rejectNetworkSpecifier(packField, "axiomletPack");
    return await resolveFilesystemPack(path.resolve(packageRoot, packField));
  }

  return await resolveFilesystemPack(path.join(packageRoot, "axiomlet.pack.yml"));
}

async function resolveSnapshotPack(
  candidate: string,
  content: FileContentProvider,
): Promise<string> {
  const relative = toRepositoryRelativePath(content.repositoryRoot, candidate);
  if (relative.length === 0) {
    throw new ConfigError(
      `Policy pack not found in the ${content.revision ?? content.source} snapshot: ${candidate}`,
    );
  }

  if (/\.(ya?ml)$/i.test(candidate)) {
    if (await content.exists(relative)) {
      return candidate;
    }
    throw new ConfigError(
      `Policy pack not found in the ${content.revision ?? content.source} snapshot: ${candidate}`,
    );
  }

  const preferred = ["axiomlet.pack.yml", "axiomlet.pack.yaml", "pack.yml", "pack.yaml"];
  for (const entry of preferred) {
    const child = relative.length === 0 ? entry : `${relative}/${entry}`;
    if (await content.exists(child)) {
      return path.join(candidate, entry);
    }
  }
  throw new ConfigError(
    `Policy pack not found in the ${content.revision ?? content.source} snapshot: ${candidate}`,
  );
}

async function resolveFilesystemPack(candidate: string): Promise<string> {
  if (!(await pathExists(candidate))) {
    throw new ConfigError(`Policy pack not found: ${candidate}`);
  }

  const info = await stat(candidate);
  if (info.isFile()) {
    if (!/\.(ya?ml)$/i.test(candidate)) {
      throw new ConfigError(`Policy pack file must be YAML (.yml or .yaml): ${candidate}`);
    }
    return candidate;
  }

  if (!info.isDirectory()) {
    throw new ConfigError(`Policy pack path is not a file or directory: ${candidate}`);
  }

  const preferred = [
    path.join(candidate, "axiomlet.pack.yml"),
    path.join(candidate, "axiomlet.pack.yaml"),
    path.join(candidate, "pack.yml"),
    path.join(candidate, "pack.yaml"),
  ];
  for (const entry of preferred) {
    if (await pathExists(entry)) {
      return entry;
    }
  }
  throw new ConfigError(
    `Policy pack directory "${candidate}" must contain axiomlet.pack.yml (or pack.yml).`,
  );
}
