import { access } from "node:fs/promises";
import path from "node:path";
import type { Finding, Rule, RuleContext } from "../core/types.js";
import { mapGlobPath, matchGlob } from "../shared/glob.js";
import { assertPlainObject, isPlainObject } from "./helpers.js";

export interface TestMapping {
  source: string;
  test: string;
}

export interface RequiredTestsOptions {
  mappings: TestMapping[];
  /**
   * When true, the mapped test path must also appear in the change set
   * (added, modified, or renamed). Default false: existence on disk is enough.
   */
  requireInChangeSet: boolean;
}

async function pathExists(absolutePath: string): Promise<boolean> {
  try {
    await access(absolutePath);
    return true;
  } catch {
    return false;
  }
}

export const requiredTestsRule: Rule = {
  id: "required-tests",
  description: "Require corresponding test files when configured source files change.",
  defaultSeverity: "error",

  validateOptions(options: unknown): RequiredTestsOptions {
    const raw = assertPlainObject(options, this.id);
    for (const key of Object.keys(raw)) {
      if (key !== "mappings" && key !== "requireInChangeSet") {
        throw new Error(
          `Rule "${this.id}" has unknown option "${key}". Allowed options: mappings, requireInChangeSet.`,
        );
      }
    }
    if (!("mappings" in raw)) {
      throw new Error(`Rule "${this.id}" requires options.mappings (array of source/test pairs).`);
    }
    const mappingsRaw = raw["mappings"];
    if (!Array.isArray(mappingsRaw) || mappingsRaw.length === 0) {
      throw new Error(`Rule "${this.id}" options.mappings must be a non-empty array.`);
    }

    const mappings: TestMapping[] = [];
    for (let i = 0; i < mappingsRaw.length; i += 1) {
      const entry = mappingsRaw[i];
      if (!isPlainObject(entry)) {
        throw new Error(`Rule "${this.id}" options.mappings[${i}] must be a mapping.`);
      }
      for (const key of Object.keys(entry)) {
        if (key !== "source" && key !== "test") {
          throw new Error(
            `Rule "${this.id}" options.mappings[${i}] has unknown key "${key}". Allowed: source, test.`,
          );
        }
      }
      const source = entry["source"];
      const test = entry["test"];
      if (typeof source !== "string" || source.trim().length === 0) {
        throw new Error(
          `Rule "${this.id}" options.mappings[${i}].source must be a non-empty string.`,
        );
      }
      if (typeof test !== "string" || test.trim().length === 0) {
        throw new Error(
          `Rule "${this.id}" options.mappings[${i}].test must be a non-empty string.`,
        );
      }
      mappings.push({ source, test });
    }

    let requireInChangeSet = false;
    if ("requireInChangeSet" in raw) {
      if (typeof raw["requireInChangeSet"] !== "boolean") {
        throw new Error(`Rule "${this.id}" options.requireInChangeSet must be a boolean when set.`);
      }
      requireInChangeSet = raw["requireInChangeSet"] as boolean;
    }

    return { mappings, requireInChangeSet };
  },

  async evaluate(context: RuleContext): Promise<Finding[]> {
    const options = context.options as RequiredTestsOptions;
    const findings: Finding[] = [];
    const changedPaths = context.changeSet.files
      .filter((file) => file.kind !== "deleted")
      .map((file) => file.path)
      .sort((a, b) => a.localeCompare(b));
    const activeInChangeSet = new Set(
      context.changeSet.files
        .filter(
          (file) => file.kind === "added" || file.kind === "modified" || file.kind === "renamed",
        )
        .map((file) => file.path.replaceAll("\\", "/")),
    );

    for (const filePath of changedPaths) {
      for (const mapping of options.mappings) {
        if (!matchGlob(mapping.source, filePath)) {
          continue;
        }
        const expectedTest = mapGlobPath(filePath, mapping.source, mapping.test);
        if (expectedTest === undefined) {
          continue;
        }
        const absoluteTest = path.resolve(context.repositoryRoot, expectedTest);
        if (!(await pathExists(absoluteTest))) {
          findings.push({
            ruleId: this.id,
            severity: context.severity,
            filePath,
            message: `Changed source "${filePath}" requires test file "${expectedTest}".`,
            suggestion: `Add ${expectedTest}, or adjust required-tests mappings.`,
          });
          continue;
        }
        if (options.requireInChangeSet && !activeInChangeSet.has(expectedTest)) {
          findings.push({
            ruleId: this.id,
            severity: context.severity,
            filePath,
            message: `Changed source "${filePath}" requires test file "${expectedTest}" in the same change set.`,
            suggestion: `Include ${expectedTest} in the change set, or set requireInChangeSet: false.`,
          });
        }
      }
    }

    return findings;
  },
};
