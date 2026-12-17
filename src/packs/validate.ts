import { ConfigError } from "../config/errors.js";
import { SUPPORTED_CONFIG_VERSION } from "../config/defaults.js";
import { validateRawConfig } from "../config/validate.js";

const PACK_ONLY_KEYS = new Set(["id", "description"]);

/**
 * Validate a pack YAML document.
 * Packs use the same fragment fields as `.axiomlet.yml` plus required `id`.
 * Nested `packs` inside a pack are rejected.
 */
export function validateRawPack(raw: unknown, packPath?: string): Record<string, unknown> {
  if (raw === null || raw === undefined) {
    throw new ConfigError(
      "Policy pack is empty. Expected a YAML mapping with version, id, and rules.",
      packPath,
    );
  }
  if (typeof raw !== "object" || Array.isArray(raw)) {
    throw new ConfigError(
      "Policy pack must be a YAML mapping (object) at the top level.",
      packPath,
    );
  }

  const record = raw as Record<string, unknown>;
  if ("packs" in record) {
    throw new ConfigError(
      'Policy packs cannot declare nested "packs". Compose packs from the repository config instead.',
      packPath,
    );
  }

  if (!("id" in record) || typeof record["id"] !== "string" || record["id"].trim().length === 0) {
    throw new ConfigError('Policy pack requires a non-empty string "id".', packPath);
  }

  if ("description" in record) {
    const description = record["description"];
    if (typeof description !== "string") {
      throw new ConfigError('"description" must be a string when present.', packPath);
    }
  }

  // Reuse config validation by temporarily stripping pack-only keys.
  const forConfig: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(record)) {
    if (PACK_ONLY_KEYS.has(key)) {
      continue;
    }
    forConfig[key] = value;
  }
  if (!("version" in forConfig)) {
    forConfig["version"] = SUPPORTED_CONFIG_VERSION;
  }
  if (!("rules" in forConfig)) {
    throw new ConfigError(
      'Policy pack requires "rules" (use `rules: {}` when the pack only contributes other fragments).',
      packPath,
    );
  }

  validateRawConfig(forConfig, packPath);
  return record;
}
