import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import type { FileContentProvider } from "../git/content.js";
import { listSnapshotFiles, readSnapshotBytes } from "../git/content.js";
import { isInsideRepository, toRepositoryRelativePath } from "../shared/confine-path.js";
import { isPackagePluginSpecifier, loadPluginsFromPaths, resolvePluginPath } from "./load.js";
import type { LoadedPlugins } from "./types.js";

export interface LoadTrustedPluginsOptions {
  specifiers: readonly string[];
  baseDir: string;
  repositoryRoot: string;
  content: FileContentProvider;
  allowPackageExtensions?: boolean;
  reservedRuleIds?: ReadonlySet<string>;
  reservedAnalyzerIds?: ReadonlySet<string>;
}

function snapshotLabel(content: FileContentProvider): string {
  return content.revision ?? content.source;
}

const trustedPluginTempRoots: string[] = [];
let trustedPluginCleanupRegistered = false;

function scheduleTrustedPluginCleanup(tempRoot: string): void {
  trustedPluginTempRoots.push(tempRoot);
  if (trustedPluginCleanupRegistered) {
    return;
  }
  trustedPluginCleanupRegistered = true;
  process.once("exit", () => {
    for (const root of trustedPluginTempRoots) {
      try {
        rmSync(root, { recursive: true, force: true });
      } catch {
        // Best-effort cleanup of materialized trusted plugin copies.
      }
    }
  });
}

async function materializeSnapshotFile(
  content: FileContentProvider,
  relativePath: string,
  destinationRoot: string,
): Promise<void> {
  const bytes = await readSnapshotBytes(content, relativePath);
  if (!bytes.ok) {
    throw new Error(
      `Failed to materialize plugin file "${relativePath}" from the ${snapshotLabel(content)} snapshot: ${bytes.message}`,
    );
  }
  const destination = path.join(destinationRoot, relativePath);
  await mkdir(path.dirname(destination), { recursive: true });
  await writeFile(destination, bytes.content);
}

/**
 * Load plugins for a non-working-tree policy snapshot.
 * In-repo modules are copied from the snapshot into a temp directory and imported
 * from that copy. Working-tree plugin code is never used as a fallback.
 */
export async function loadTrustedSnapshotPlugins(
  options: LoadTrustedPluginsOptions,
): Promise<LoadedPlugins> {
  const materializedPaths: string[] = [];
  let tempRoot: string | undefined;

  try {
    for (const specifier of options.specifiers) {
      if (isPackagePluginSpecifier(specifier)) {
        if (options.allowPackageExtensions !== true) {
          throw new Error(
            `Plugin package "${specifier.trim()}" cannot be trusted from a Git snapshot. Pass --allow-package-extensions to opt in, or vendor the plugin module in the repository.`,
          );
        }
        materializedPaths.push(
          resolvePluginPath(specifier, options.baseDir, options.repositoryRoot),
        );
        continue;
      }

      const resolved = resolvePluginPath(specifier, options.baseDir, options.repositoryRoot);
      if (!isInsideRepository(options.repositoryRoot, resolved)) {
        throw new Error(
          `Plugin path "${specifier}" is outside the repository, so trust cannot be established from the ${snapshotLabel(options.content)} snapshot.`,
        );
      }

      const relative = toRepositoryRelativePath(options.repositoryRoot, resolved);
      if (!(await options.content.exists(relative))) {
        throw new Error(
          `Plugin module "${relative}" is not present in the ${snapshotLabel(options.content)} snapshot.`,
        );
      }

      if (tempRoot === undefined) {
        tempRoot = await mkdtemp(path.join(os.tmpdir(), "axiomlet-trusted-plugins-"));
      }

      const pluginDir = path.posix.dirname(relative);
      const snapshotFiles = await listSnapshotFiles(options.content);
      const toCopy =
        pluginDir === "." || pluginDir.length === 0
          ? [relative]
          : snapshotFiles.filter(
              (filePath) => filePath === relative || filePath.startsWith(`${pluginDir}/`),
            );
      if (!toCopy.includes(relative)) {
        toCopy.push(relative);
      }
      for (const filePath of toCopy) {
        await materializeSnapshotFile(options.content, filePath, tempRoot);
      }
      materializedPaths.push(path.join(tempRoot, relative));
    }

    const loaded = await loadPluginsFromPaths(materializedPaths, {
      ...(options.reservedRuleIds !== undefined
        ? { reservedRuleIds: options.reservedRuleIds }
        : {}),
      ...(options.reservedAnalyzerIds !== undefined
        ? { reservedAnalyzerIds: options.reservedAnalyzerIds }
        : {}),
    });
    if (tempRoot !== undefined) {
      // Keep materialized files until process exit so plugin evaluate() can read siblings.
      scheduleTrustedPluginCleanup(tempRoot);
    }
    return loaded;
  } catch (error) {
    if (tempRoot !== undefined) {
      await rm(tempRoot, { recursive: true, force: true });
    }
    throw error;
  }
}
