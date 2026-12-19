import { readFile } from "node:fs/promises";
import path from "node:path";
import { parse as parseYaml } from "yaml";
import { ConfigError } from "../config/errors.js";
import { normalizeConfig } from "../config/normalize.js";
import type { AxiomletConfig } from "../config/types.js";
import { isInsideRepository, toRepositoryRelativePath } from "../shared/confine-path.js";
import { isPackagePackSpecifier, resolvePackPath, type ResolvePackOptions } from "./resolve.js";
import type { LoadedPack } from "./types.js";
import { validateRawPack } from "./validate.js";

function emptyPackConfig(): AxiomletConfig {
  return {
    version: 1,
    rules: {},
    include: [],
    exclude: [],
    languages: {},
    suppressions: [],
    baseline: "",
    plugins: [],
    packs: [],
    conditionals: [],
    profiles: {},
  };
}

/**
 * Rewrite relative plugin paths so they resolve from the repository root later.
 */
function rewritePluginsForRepo(
  plugins: readonly string[],
  packDir: string,
  repositoryRoot: string,
): string[] {
  return plugins.map((specifier) => {
    const trimmed = specifier.trim();
    if (trimmed.startsWith(".") || trimmed.startsWith("/") || path.isAbsolute(trimmed)) {
      const absolute = path.resolve(packDir, trimmed);
      let relative = path.relative(repositoryRoot, absolute).replaceAll("\\", "/");
      if (!relative.startsWith(".") && !path.isAbsolute(relative)) {
        relative = `./${relative}`;
      }
      return relative;
    }
    return trimmed;
  });
}

export interface LoadPackOptions extends ResolvePackOptions {
  baseDir: string;
  repositoryRoot: string;
}

async function readPackText(
  packPath: string,
  options: LoadPackOptions,
  fromPackage: boolean,
): Promise<string> {
  const content = options.content;
  // Package-name packs are not Git objects. After --allow-package-extensions,
  // read their YAML from disk even on --staged / --base checks.
  if (
    !fromPackage &&
    content !== undefined &&
    content.source !== "working-tree" &&
    isInsideRepository(options.repositoryRoot, packPath)
  ) {
    const relative = toRepositoryRelativePath(options.repositoryRoot, packPath);
    const result = await content.readText(relative);
    if (!result.ok) {
      throw new ConfigError(`Failed to read policy pack: ${result.message}`, packPath);
    }
    return result.content;
  }

  try {
    return await readFile(packPath, "utf8");
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    throw new ConfigError(`Failed to read policy pack: ${detail}`, packPath);
  }
}

/**
 * Load and normalize a single policy pack from a specifier.
 */
export async function loadPack(specifier: string, options: LoadPackOptions): Promise<LoadedPack> {
  const packPath = await resolvePackPath(specifier, options.baseDir, options.repositoryRoot, {
    ...(options.content !== undefined ? { content: options.content } : {}),
    ...(options.allowPackageExtensions !== undefined
      ? { allowPackageExtensions: options.allowPackageExtensions }
      : {}),
  });

  const text = await readPackText(packPath, options, isPackagePackSpecifier(specifier));

  let raw: unknown;
  try {
    raw = parseYaml(text, { strict: true, uniqueKeys: true });
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    throw new ConfigError(`Invalid pack YAML: ${detail}`, packPath);
  }

  const validated = validateRawPack(raw, packPath);
  const id = String(validated["id"]).trim();
  const description =
    typeof validated["description"] === "string" ? validated["description"].trim() : undefined;

  const forNormalize: Record<string, unknown> = { ...validated };
  delete forNormalize["id"];
  delete forNormalize["description"];
  if (!("version" in forNormalize)) {
    forNormalize["version"] = 1;
  }
  // Packs never carry packs.
  delete forNormalize["packs"];

  const config = normalizeConfig(forNormalize);
  const packDir = path.dirname(packPath);
  const rewritten: AxiomletConfig = {
    ...config,
    plugins: rewritePluginsForRepo(config.plugins, packDir, options.repositoryRoot),
    packs: [],
  };

  return {
    id,
    ...(description !== undefined && description.length > 0 ? { description } : {}),
    packPath,
    config: rewritten,
  };
}

/**
 * Load packs for a list of specifiers (order preserved, de-duplicated by resolved path).
 */
export async function loadPacks(
  specifiers: readonly string[],
  options: LoadPackOptions,
): Promise<LoadedPack[]> {
  const loaded: LoadedPack[] = [];
  const seenPaths = new Set<string>();
  for (const specifier of specifiers) {
    const pack = await loadPack(specifier, options);
    const key = path.resolve(pack.packPath);
    if (seenPaths.has(key)) {
      continue;
    }
    seenPaths.add(key);
    loaded.push(pack);
  }
  return loaded;
}

export { emptyPackConfig };
