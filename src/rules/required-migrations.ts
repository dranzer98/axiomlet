import { access } from "node:fs/promises";
import path from "node:path";
import type { Finding, Rule, RuleContext } from "../core/types.js";
import { mapGlobPath, matchGlob } from "../shared/glob.js";
import { assertPlainObject, assertStringArray, isPlainObject } from "./helpers.js";

export interface MigrationMapping {
  when: string;
  require: string[];
}

export interface RequiredMigrationsOptions {
  mappings: MigrationMapping[];
}

async function pathExists(absolutePath: string): Promise<boolean> {
  try {
    await access(absolutePath);
    return true;
  } catch {
    return false;
  }
}

function expandRequiredPath(
  changedPath: string,
  when: string,
  required: string,
): string | undefined {
  if (!required.includes("*")) {
    return required.replaceAll("\\", "/");
  }
  return mapGlobPath(changedPath, when, required);
}

export const requiredMigrationsRule: Rule = {
  id: "required-migrations",
  description:
    "Require migration companion files to exist, and to join the change set when a migration is added or renamed.",
  defaultSeverity: "error",

  validateOptions(options: unknown): RequiredMigrationsOptions {
    const raw = assertPlainObject(options, this.id);
    for (const key of Object.keys(raw)) {
      if (key !== "mappings") {
        throw new Error(
          `Rule "${this.id}" has unknown option "${key}". Allowed options: mappings.`,
        );
      }
    }
    if (!("mappings" in raw)) {
      throw new Error(
        `Rule "${this.id}" requires options.mappings (array of when/require entries).`,
      );
    }
    const mappingsRaw = raw["mappings"];
    if (!Array.isArray(mappingsRaw) || mappingsRaw.length === 0) {
      throw new Error(`Rule "${this.id}" options.mappings must be a non-empty array.`);
    }

    const mappings: MigrationMapping[] = [];
    for (let i = 0; i < mappingsRaw.length; i += 1) {
      const entry = mappingsRaw[i];
      if (!isPlainObject(entry)) {
        throw new Error(`Rule "${this.id}" options.mappings[${i}] must be a mapping.`);
      }
      for (const key of Object.keys(entry)) {
        if (key !== "when" && key !== "require") {
          throw new Error(
            `Rule "${this.id}" options.mappings[${i}] has unknown key "${key}". Allowed: when, require.`,
          );
        }
      }
      const when = entry["when"];
      if (typeof when !== "string" || when.trim().length === 0) {
        throw new Error(
          `Rule "${this.id}" options.mappings[${i}].when must be a non-empty string.`,
        );
      }
      assertStringArray(entry["require"], this.id, `mappings[${i}].require`);
      if ((entry["require"] as string[]).length === 0) {
        throw new Error(
          `Rule "${this.id}" options.mappings[${i}].require must be a non-empty array.`,
        );
      }
      mappings.push({
        when,
        require: [...(entry["require"] as string[])],
      });
    }
    return { mappings };
  },

  async evaluate(context: RuleContext): Promise<Finding[]> {
    const options = context.options as RequiredMigrationsOptions;
    const findings: Finding[] = [];

    const changeByPath = new Map(
      context.changeSet.files.map((file) => [file.path.replaceAll("\\", "/"), file]),
    );
    const activeInChangeSet = new Set(
      context.changeSet.files
        .filter(
          (file) => file.kind === "added" || file.kind === "modified" || file.kind === "renamed",
        )
        .map((file) => file.path.replaceAll("\\", "/")),
    );

    const changedPaths = [...changeByPath.keys()].sort((a, b) => a.localeCompare(b));

    for (const filePath of changedPaths) {
      const changed = changeByPath.get(filePath)!;
      if (changed.kind === "deleted") {
        continue;
      }
      for (const mapping of options.mappings) {
        if (!matchGlob(mapping.when, filePath)) {
          continue;
        }
        for (const required of mapping.require) {
          const expected = expandRequiredPath(filePath, mapping.when, required);
          if (expected === undefined) {
            continue;
          }
          const absolute = path.resolve(context.repositoryRoot, expected);
          if (!(await pathExists(absolute))) {
            findings.push({
              ruleId: this.id,
              severity: context.severity,
              filePath,
              message: `Migration path "${filePath}" requires companion file "${expected}".`,
              suggestion: `Add ${expected}, or adjust required-migrations mappings.`,
            });
            continue;
          }
          if (
            (changed.kind === "added" || changed.kind === "renamed") &&
            !activeInChangeSet.has(expected)
          ) {
            findings.push({
              ruleId: this.id,
              severity: context.severity,
              filePath,
              message: `Added or renamed migration "${filePath}" requires companion "${expected}" in the same change set.`,
              suggestion: `Include ${expected} in the change set with the migration, or adjust required-migrations mappings.`,
            });
          }
        }
      }
    }

    return findings;
  },
};
