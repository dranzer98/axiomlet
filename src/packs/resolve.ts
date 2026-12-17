import { access, readFile, stat } from "node:fs/promises";
import { createRequire } from "node:module";
import path from "node:path";
import { ConfigError } from "../config/errors.js";

async function pathExists(filePath: string): Promise<boolean> {
  try {
    await access(filePath);
    return true;
  } catch {
    return false;
  }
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

/**
 * Resolve a pack specifier to an absolute YAML file path.
 */
export async function resolvePackPath(
  specifier: string,
  baseDir: string,
  repositoryRoot: string,
): Promise<string> {
  const trimmed = specifier.trim();
  if (trimmed.length === 0) {
    throw new ConfigError("Pack path must be a non-empty string.");
  }
  rejectNetworkSpecifier(trimmed, "Pack");

  if (trimmed.startsWith(".") || trimmed.startsWith("/") || path.isAbsolute(trimmed)) {
    const resolved = path.resolve(baseDir, trimmed);
    return await resolveFilesystemPack(resolved);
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
