import { readFile } from "node:fs/promises";
import path from "node:path";
import { parse as parseYaml } from "yaml";
import { ConfigError } from "../config/errors.js";
import { normalizeConfig } from "../config/normalize.js";
import type { AxiomletConfig } from "../config/types.js";
import { resolvePackPath } from "./resolve.js";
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

/**
 * Load and normalize a single policy pack from a specifier.
 */
export async function loadPack(
  specifier: string,
  options: {
    baseDir: string;
    repositoryRoot: string;
  },
): Promise<LoadedPack> {
  const packPath = await resolvePackPath(specifier, options.baseDir, options.repositoryRoot);

  let text: string;
  try {
    text = await readFile(packPath, "utf8");
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    throw new ConfigError(`Failed to read policy pack: ${detail}`, packPath);
  }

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
  options: {
    baseDir: string;
    repositoryRoot: string;
  },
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
