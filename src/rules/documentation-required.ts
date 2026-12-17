import type { Finding, Rule, RuleContext } from "../core/types.js";
import { matchAnyGlob } from "../shared/glob.js";
import { assertPlainObject, assertStringArray, isPlainObject } from "./helpers.js";

export interface DocumentationRequirement {
  when: string[];
  docs: string[];
}

export interface DocumentationRequiredOptions {
  requirements: DocumentationRequirement[];
}

function isActiveChange(kind: string): boolean {
  return kind === "added" || kind === "modified" || kind === "renamed";
}

export const documentationRequiredRule: Rule = {
  id: "documentation-required",
  description:
    "Require documentation paths to appear in the change set when matching source paths change.",
  defaultSeverity: "error",

  validateOptions(options: unknown): DocumentationRequiredOptions {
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
        `Rule "${this.id}" requires options.requirements (array of when/docs entries).`,
      );
    }
    const requirementsRaw = raw["requirements"];
    if (!Array.isArray(requirementsRaw) || requirementsRaw.length === 0) {
      throw new Error(`Rule "${this.id}" options.requirements must be a non-empty array.`);
    }

    const requirements: DocumentationRequirement[] = [];
    for (let i = 0; i < requirementsRaw.length; i += 1) {
      const entry = requirementsRaw[i];
      if (!isPlainObject(entry)) {
        throw new Error(`Rule "${this.id}" options.requirements[${i}] must be a mapping.`);
      }
      for (const key of Object.keys(entry)) {
        if (key !== "when" && key !== "docs") {
          throw new Error(
            `Rule "${this.id}" options.requirements[${i}] has unknown key "${key}". Allowed: when, docs.`,
          );
        }
      }
      assertStringArray(entry["when"], this.id, `requirements[${i}].when`);
      if ((entry["when"] as string[]).length === 0) {
        throw new Error(
          `Rule "${this.id}" options.requirements[${i}].when must be a non-empty array.`,
        );
      }
      assertStringArray(entry["docs"], this.id, `requirements[${i}].docs`);
      if ((entry["docs"] as string[]).length === 0) {
        throw new Error(
          `Rule "${this.id}" options.requirements[${i}].docs must be a non-empty array.`,
        );
      }
      requirements.push({
        when: [...(entry["when"] as string[])],
        docs: [...(entry["docs"] as string[])],
      });
    }
    return { requirements };
  },

  evaluate(context: RuleContext): Finding[] {
    const options = context.options as DocumentationRequiredOptions;
    const activeFiles = context.changeSet.files
      .filter((file) => isActiveChange(file.kind))
      .map((file) => file.path.replaceAll("\\", "/"))
      .sort((a, b) => a.localeCompare(b));

    const findings: Finding[] = [];

    for (let i = 0; i < options.requirements.length; i += 1) {
      const requirement = options.requirements[i]!;
      const triggers = activeFiles.filter((filePath) => matchAnyGlob(requirement.when, filePath));
      if (triggers.length === 0) {
        continue;
      }
      const docsPresent = activeFiles.some((filePath) => matchAnyGlob(requirement.docs, filePath));
      if (docsPresent) {
        continue;
      }
      findings.push({
        ruleId: this.id,
        severity: context.severity,
        filePath: triggers[0]!,
        message: `Changed paths matching requirements[${i}].when require a documentation update (${requirement.docs.join(", ")}).`,
        suggestion:
          "Include a matching docs path in the same change set, or adjust documentation-required requirements.",
      });
    }

    return findings;
  },
};
