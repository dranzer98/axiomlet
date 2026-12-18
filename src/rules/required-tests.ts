import type { Finding, Rule, RuleContext } from "../core/types.js";
import { mapGlobPath, matchGlob } from "../shared/glob.js";
import {
  activeChangePathSet,
  evaluateCompanionRequirement,
  parseCompanionMode,
  type CompanionMode,
} from "./companion-modes.js";
import { assertPlainObject, isPlainObject } from "./helpers.js";

export interface TestMapping {
  source: string;
  test: string;
  /**
   * Companion requirement mode. Default `exists` (backward compatible).
   * Modes check presence and/or patch inclusion only; not whether tests are adequate.
   */
  mode: CompanionMode;
}

export interface RequiredTestsOptions {
  mappings: TestMapping[];
  /**
   * When true, the mapped test path must also appear in the change set
   * (added, modified, or renamed), in addition to existing. Default false.
   * Prefer per-mapping `mode: exists-and-changed` for new configs; this flag
   * remains for backward compatibility with v0.2 polish configs.
   */
  requireInChangeSet: boolean;
}

function effectiveMode(mappingMode: CompanionMode, requireInChangeSet: boolean): CompanionMode {
  if (!requireInChangeSet) {
    return mappingMode;
  }
  // Legacy flag meant existence plus patch inclusion. Only upgrade the default
  // `exists` mode; explicit `changed` must stay patch-inclusion-only.
  if (mappingMode === "exists") {
    return "exists-and-changed";
  }
  return mappingMode;
}

function failureMessage(
  mode: CompanionMode,
  filePath: string,
  expectedTest: string,
  failure: "missing-exists" | "missing-changed",
): string {
  if (failure === "missing-exists") {
    return `Changed source "${filePath}" requires test file "${expectedTest}".`;
  }
  if (mode === "changed") {
    return `Changed source "${filePath}" requires test file "${expectedTest}" in the same change set.`;
  }
  return `Changed source "${filePath}" requires test file "${expectedTest}" to exist and be included in the same change set.`;
}

export const requiredTestsRule: Rule = {
  id: "required-tests",
  description:
    "Require corresponding test files (exists / changed / exists-and-changed) when configured source files change.",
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
        if (key !== "source" && key !== "test" && key !== "mode") {
          throw new Error(
            `Rule "${this.id}" options.mappings[${i}] has unknown key "${key}". Allowed: source, test, mode.`,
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
      const mode = parseCompanionMode(
        entry["mode"],
        this.id,
        `options.mappings[${i}].mode`,
        "exists",
      );
      mappings.push({ source, test, mode });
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
    const seen = new Set<string>();
    const activeInChangeSet = activeChangePathSet(context.changeSet);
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
        const mode = effectiveMode(mapping.mode, options.requireInChangeSet);
        const dedupeKey = `${filePath}|${expectedTest}|${mode}`;
        if (seen.has(dedupeKey)) {
          continue;
        }
        const check = await evaluateCompanionRequirement({
          mode,
          expectedPath: expectedTest,
          repositoryRoot: context.repositoryRoot,
          activeInChangeSet,
          ...(context.content !== undefined ? { content: context.content } : {}),
        });
        if (check.ok || check.failure === undefined) {
          continue;
        }
        seen.add(dedupeKey);
        const suggestion =
          options.requireInChangeSet && mapping.mode === "exists"
            ? `Include ${expectedTest} in the change set, or set requireInChangeSet: false.`
            : `Satisfy companion mode "${mode}" for ${expectedTest}, or adjust required-tests mappings.`;
        findings.push({
          ruleId: this.id,
          severity: context.severity,
          filePath,
          message: failureMessage(mode, filePath, expectedTest, check.failure),
          suggestion,
        });
      }
    }

    return findings;
  },
};
