import type { Finding, Rule, RuleContext } from "../core/types.js";
import { mapGlobPath, matchGlob } from "../shared/glob.js";
import {
  activeChangePathSet,
  evaluateCompanionRequirement,
  parseCompanionMode,
  type CompanionMode,
} from "./companion-modes.js";
import { assertPlainObject, assertStringArray, isPlainObject } from "./helpers.js";

export interface FileRequirement {
  when: string;
  require: string[];
  /** Optional label for clearer findings. */
  name?: string;
  /**
   * Companion requirement mode. Default `exists` (backward compatible).
   * Modes check presence and/or patch inclusion only; not file contents.
   */
  mode: CompanionMode;
}

export interface RequiredFilesOptions {
  requirements: FileRequirement[];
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

function failureMessage(
  mode: CompanionMode,
  filePath: string,
  expected: string,
  failure: "missing-exists" | "missing-changed",
  name?: string,
): string {
  const label = name !== undefined ? ` (${name})` : "";
  if (failure === "missing-exists") {
    return `Changed path "${filePath}" requires file "${expected}"${label}.`;
  }
  if (mode === "changed") {
    return `Changed path "${filePath}" requires "${expected}" in the same change set${label}.`;
  }
  return `Changed path "${filePath}" requires "${expected}" to exist and be included in the same change set${label}.`;
}

export const requiredFilesRule: Rule = {
  id: "required-files",
  description:
    "Require configured companion files (exists / changed / exists-and-changed) when matching paths change.",
  defaultSeverity: "error",

  validateOptions(options: unknown): RequiredFilesOptions {
    const raw = assertPlainObject(options, this.id);
    for (const key of Object.keys(raw)) {
      if (key !== "requirements") {
        throw new Error(
          `Rule "${this.id}" has unknown option "${key}". Allowed options: requirements.`,
        );
      }
    }
    if (!("requirements" in raw)) {
      throw new Error(
        `Rule "${this.id}" requires options.requirements (array of when/require entries).`,
      );
    }
    const requirementsRaw = raw["requirements"];
    if (!Array.isArray(requirementsRaw) || requirementsRaw.length === 0) {
      throw new Error(`Rule "${this.id}" options.requirements must be a non-empty array.`);
    }

    const requirements: FileRequirement[] = [];
    for (let i = 0; i < requirementsRaw.length; i += 1) {
      const entry = requirementsRaw[i];
      if (!isPlainObject(entry)) {
        throw new Error(`Rule "${this.id}" options.requirements[${i}] must be a mapping.`);
      }
      for (const key of Object.keys(entry)) {
        if (key !== "when" && key !== "require" && key !== "mode" && key !== "name") {
          throw new Error(
            `Rule "${this.id}" options.requirements[${i}] has unknown key "${key}". Allowed: when, require, mode, name.`,
          );
        }
      }
      const when = entry["when"];
      if (typeof when !== "string" || when.trim().length === 0) {
        throw new Error(
          `Rule "${this.id}" options.requirements[${i}].when must be a non-empty string.`,
        );
      }
      assertStringArray(entry["require"], this.id, `requirements[${i}].require`);
      if ((entry["require"] as string[]).length === 0) {
        throw new Error(
          `Rule "${this.id}" options.requirements[${i}].require must be a non-empty array.`,
        );
      }
      const mode = parseCompanionMode(
        entry["mode"],
        this.id,
        `options.requirements[${i}].mode`,
        "exists",
      );
      const nameRaw = entry["name"];
      let name: string | undefined;
      if (nameRaw !== undefined) {
        if (typeof nameRaw !== "string" || nameRaw.trim().length === 0) {
          throw new Error(
            `Rule "${this.id}" options.requirements[${i}].name must be a non-empty string when set.`,
          );
        }
        name = nameRaw.trim();
      }
      requirements.push({
        when,
        require: [...(entry["require"] as string[])],
        mode,
        ...(name !== undefined ? { name } : {}),
      });
    }
    return { requirements };
  },

  async evaluate(context: RuleContext): Promise<Finding[]> {
    const options = context.options as RequiredFilesOptions;
    const findings: Finding[] = [];
    const seen = new Set<string>();
    const activeInChangeSet = activeChangePathSet(context.changeSet);
    const changedPaths = context.changeSet.files
      .filter((file) => file.kind !== "deleted")
      .map((file) => file.path)
      .sort((a, b) => a.localeCompare(b));

    for (const filePath of changedPaths) {
      for (const requirement of options.requirements) {
        if (!matchGlob(requirement.when, filePath)) {
          continue;
        }
        for (const required of requirement.require) {
          const expected = expandRequiredPath(filePath, requirement.when, required);
          if (expected === undefined) {
            continue;
          }
          const dedupeKey = `${filePath}|${expected}|${requirement.mode}|${requirement.name ?? ""}`;
          if (seen.has(dedupeKey)) {
            continue;
          }
          const check = await evaluateCompanionRequirement({
            mode: requirement.mode,
            expectedPath: expected,
            repositoryRoot: context.repositoryRoot,
            activeInChangeSet,
            ...(context.content !== undefined ? { content: context.content } : {}),
          });
          if (check.ok || check.failure === undefined) {
            continue;
          }
          seen.add(dedupeKey);
          findings.push({
            ruleId: this.id,
            severity: context.severity,
            filePath,
            message: failureMessage(
              requirement.mode,
              filePath,
              expected,
              check.failure,
              requirement.name,
            ),
            suggestion: `Satisfy companion mode "${requirement.mode}" for ${expected}, or adjust required-files requirements.`,
          });
        }
      }
    }

    return findings;
  },
};
