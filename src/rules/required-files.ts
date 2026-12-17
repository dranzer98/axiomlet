import { access } from "node:fs/promises";
import path from "node:path";
import type { Finding, Rule, RuleContext } from "../core/types.js";
import { mapGlobPath, matchGlob } from "../shared/glob.js";
import { assertPlainObject, assertStringArray, isPlainObject } from "./helpers.js";

export interface FileRequirement {
  when: string;
  require: string[];
}

export interface RequiredFilesOptions {
  requirements: FileRequirement[];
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

export const requiredFilesRule: Rule = {
  id: "required-files",
  description: "Require configured companion files to exist when matching paths change.",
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
        if (key !== "when" && key !== "require") {
          throw new Error(
            `Rule "${this.id}" options.requirements[${i}] has unknown key "${key}". Allowed: when, require.`,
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
      requirements.push({
        when,
        require: [...(entry["require"] as string[])],
      });
    }
    return { requirements };
  },

  async evaluate(context: RuleContext): Promise<Finding[]> {
    const options = context.options as RequiredFilesOptions;
    const findings: Finding[] = [];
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
          const absolute = path.resolve(context.repositoryRoot, expected);
          if (await pathExists(absolute)) {
            continue;
          }
          findings.push({
            ruleId: this.id,
            severity: context.severity,
            filePath,
            message: `Changed path "${filePath}" requires file "${expected}".`,
            suggestion: `Add ${expected}, or adjust required-files requirements.`,
          });
        }
      }
    }

    return findings;
  },
};
