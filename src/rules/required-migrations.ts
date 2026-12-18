import type { Finding, Rule, RuleContext } from "../core/types.js";
import { mapGlobPath, matchGlob } from "../shared/glob.js";
import {
  activeChangePathSet,
  changeByPathMap,
  evaluateCompanionRequirement,
  evaluateLegacyMigrationCompanion,
  parseCompanionMode,
  type CompanionMode,
} from "./companion-modes.js";
import { assertPlainObject, assertStringArray, isPlainObject } from "./helpers.js";

export interface MigrationMapping {
  when: string;
  require: string[];
  /**
   * When set, uses the standard companion mode.
   * When omitted, preserves legacy behavior: always require exists; also require
   * change-set inclusion when the trigger is added or renamed.
   */
  mode?: CompanionMode;
}

export interface RequiredMigrationsOptions {
  mappings: MigrationMapping[];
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
    "Require migration companion files to exist (and optionally join the change set) when migration paths change.",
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
        if (key !== "when" && key !== "require" && key !== "mode") {
          throw new Error(
            `Rule "${this.id}" options.mappings[${i}] has unknown key "${key}". Allowed: when, require, mode.`,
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
      const mapping: MigrationMapping = {
        when,
        require: [...(entry["require"] as string[])],
      };
      if ("mode" in entry) {
        mapping.mode = parseCompanionMode(
          entry["mode"],
          this.id,
          `options.mappings[${i}].mode`,
          "exists",
        );
      }
      mappings.push(mapping);
    }
    return { mappings };
  },

  async evaluate(context: RuleContext): Promise<Finding[]> {
    const options = context.options as RequiredMigrationsOptions;
    const findings: Finding[] = [];
    const seen = new Set<string>();

    const changeByPath = changeByPathMap(context.changeSet);
    const activeInChangeSet = activeChangePathSet(context.changeSet);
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
          const modeKey = mapping.mode ?? "legacy";
          const dedupeKey = `${filePath}|${expected}|${modeKey}`;
          if (seen.has(dedupeKey)) {
            continue;
          }

          const check =
            mapping.mode === undefined
              ? await evaluateLegacyMigrationCompanion({
                  triggerKind: changed.kind,
                  expectedPath: expected,
                  repositoryRoot: context.repositoryRoot,
                  activeInChangeSet,
                  ...(context.content !== undefined ? { content: context.content } : {}),
                })
              : await evaluateCompanionRequirement({
                  mode: mapping.mode,
                  expectedPath: expected,
                  repositoryRoot: context.repositoryRoot,
                  activeInChangeSet,
                  ...(context.content !== undefined ? { content: context.content } : {}),
                });

          if (check.ok || check.failure === undefined) {
            continue;
          }
          seen.add(dedupeKey);

          if (check.failure === "missing-exists") {
            findings.push({
              ruleId: this.id,
              severity: context.severity,
              filePath,
              message: `Migration path "${filePath}" requires companion file "${expected}".`,
              suggestion: `Add ${expected}, or adjust required-migrations mappings.`,
            });
            continue;
          }

          // missing-changed
          if (mapping.mode === undefined) {
            findings.push({
              ruleId: this.id,
              severity: context.severity,
              filePath,
              message: `Added or renamed migration "${filePath}" requires companion "${expected}" in the same change set.`,
              suggestion: `Include ${expected} in the change set with the migration, or adjust required-migrations mappings.`,
            });
          } else if (mapping.mode === "changed") {
            findings.push({
              ruleId: this.id,
              severity: context.severity,
              filePath,
              message: `Migration path "${filePath}" requires companion "${expected}" in the same change set.`,
              suggestion: `Include ${expected} in the change set, or adjust required-migrations mappings.`,
            });
          } else {
            findings.push({
              ruleId: this.id,
              severity: context.severity,
              filePath,
              message: `Migration path "${filePath}" requires companion "${expected}" to exist and be included in the same change set.`,
              suggestion: `Include ${expected} in the change set, or adjust required-migrations mappings.`,
            });
          }
        }
      }
    }

    return findings;
  },
};
