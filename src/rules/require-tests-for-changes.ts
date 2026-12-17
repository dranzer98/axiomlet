import { access } from "node:fs/promises";
import path from "node:path";
import type { Finding, Rule, RuleContext } from "../core/types.js";
import { mapGlobPath, matchGlob } from "../shared/glob.js";
import { assertPlainObject, isPlainObject } from "./helpers.js";

export interface TestMapping {
  source: string;
  test: string;
}

export interface RequireTestsForChangesOptions {
  mappings: TestMapping[];
}

async function pathExists(absolutePath: string): Promise<boolean> {
  try {
    await access(absolutePath);
    return true;
  } catch {
    return false;
  }
}

export const requireTestsForChangesRule: Rule = {
  id: "require-tests-for-changes",
  description: "Require corresponding test files when configured source files change.",
  defaultSeverity: "error",

  validateOptions(options: unknown): RequireTestsForChangesOptions {
    const raw = assertPlainObject(options, this.id);
    for (const key of Object.keys(raw)) {
      if (key !== "mappings") {
        throw new Error(
          `Rule "${this.id}" has unknown option "${key}". Allowed options: mappings.`,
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
    return { mappings };
  },

  async evaluate(context: RuleContext): Promise<Finding[]> {
    const options = context.options as RequireTestsForChangesOptions;
    const findings: Finding[] = [];
    const changedPaths = context.changeSet.files
      .filter((file) => file.kind !== "deleted")
      .map((file) => file.path)
      .sort((a, b) => a.localeCompare(b));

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
        if (await pathExists(absoluteTest)) {
          continue;
        }
        findings.push({
          ruleId: this.id,
          severity: context.severity,
          filePath,
          message: `Changed source "${filePath}" requires test file "${expectedTest}".`,
          suggestion: `Add ${expectedTest}, or adjust require-tests-for-changes mappings.`,
        });
      }
    }

    return findings;
  },
};
