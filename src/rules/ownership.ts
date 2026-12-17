import type { Finding, Rule, RuleContext } from "../core/types.js";
import { matchAnyGlob } from "../shared/glob.js";
import { assertBoolean, assertPlainObject, assertStringArray, isPlainObject } from "./helpers.js";

export interface OwnershipEntry {
  paths: string[];
  owners: string[];
}

export interface OwnershipOptions {
  entries: OwnershipEntry[];
  /** When non-empty, coverage checks only apply to changed paths matching these globs. */
  include: string[];
  /**
   * When true (default), every in-scope changed path must match at least one entry.
   * Set false to only validate that configured entries are well-formed (no findings).
   */
  requireCoverage: boolean;
}

function ownersForPath(entries: readonly OwnershipEntry[], filePath: string): string[] {
  const owners = new Set<string>();
  for (const entry of entries) {
    if (matchAnyGlob(entry.paths, filePath)) {
      for (const owner of entry.owners) {
        owners.add(owner);
      }
    }
  }
  return [...owners].sort((a, b) => a.localeCompare(b));
}

export const ownershipRule: Rule = {
  id: "ownership",
  description: "Require configured ownership coverage for changed paths.",
  defaultSeverity: "error",

  validateOptions(options: unknown): OwnershipOptions {
    const raw = assertPlainObject(options, this.id);
    for (const key of Object.keys(raw)) {
      if (key !== "entries" && key !== "include" && key !== "requireCoverage") {
        throw new Error(
          `Rule "${this.id}" has unknown option "${key}". Allowed options: entries, include, requireCoverage.`,
        );
      }
    }
    if (!("entries" in raw)) {
      throw new Error(`Rule "${this.id}" requires options.entries (array of ownership mappings).`);
    }
    const entriesRaw = raw["entries"];
    if (!Array.isArray(entriesRaw) || entriesRaw.length === 0) {
      throw new Error(`Rule "${this.id}" options.entries must be a non-empty array.`);
    }

    const entries: OwnershipEntry[] = [];
    for (let i = 0; i < entriesRaw.length; i += 1) {
      const entry = entriesRaw[i];
      if (!isPlainObject(entry)) {
        throw new Error(`Rule "${this.id}" options.entries[${i}] must be a mapping.`);
      }
      for (const key of Object.keys(entry)) {
        if (key !== "paths" && key !== "owners") {
          throw new Error(
            `Rule "${this.id}" options.entries[${i}] has unknown key "${key}". Allowed: paths, owners.`,
          );
        }
      }
      assertStringArray(entry["paths"], this.id, `entries[${i}].paths`);
      assertStringArray(entry["owners"], this.id, `entries[${i}].owners`);
      if ((entry["paths"] as string[]).length === 0 || (entry["owners"] as string[]).length === 0) {
        throw new Error(
          `Rule "${this.id}" options.entries[${i}] requires non-empty paths and owners arrays.`,
        );
      }
      entries.push({
        paths: [...(entry["paths"] as string[])],
        owners: [...(entry["owners"] as string[])],
      });
    }

    let include: string[] = [];
    if ("include" in raw) {
      assertStringArray(raw["include"], this.id, "include");
      include = [...(raw["include"] as string[])];
    }

    let requireCoverage = true;
    if ("requireCoverage" in raw) {
      assertBoolean(raw["requireCoverage"], this.id, "requireCoverage");
      requireCoverage = raw["requireCoverage"];
    }

    return { entries, include, requireCoverage };
  },

  evaluate(context: RuleContext): Finding[] {
    const options = context.options as OwnershipOptions;
    if (!options.requireCoverage) {
      return [];
    }

    const findings: Finding[] = [];
    const files = [...context.changeSet.files].sort((a, b) => a.path.localeCompare(b.path));

    for (const file of files) {
      if (file.kind === "deleted") {
        continue;
      }
      if (options.include.length > 0 && !matchAnyGlob(options.include, file.path)) {
        continue;
      }
      const owners = ownersForPath(options.entries, file.path);
      if (owners.length > 0) {
        continue;
      }
      findings.push({
        ruleId: this.id,
        severity: context.severity,
        filePath: file.path,
        message: `Changed path "${file.path}" has no matching ownership entry.`,
        suggestion: "Add an ownership entry covering this path, or adjust ownership include.",
      });
    }

    return findings;
  },
};
