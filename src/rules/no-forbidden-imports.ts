import type { Finding, Rule, RuleContext } from "../core/types.js";
import { matchGlob } from "../shared/glob.js";
import { pathVariantsForMatch } from "../shared/path-variants.js";
import { assertPlainObject, assertStringArray } from "./helpers.js";

export interface NoForbiddenImportsOptions {
  forbidden: string[];
}

/** True when pattern has no `*` wildcards (exact package/path name). */
function isLiteralPattern(pattern: string): boolean {
  return !pattern.includes("*");
}

/**
 * Match a forbidden pattern against a specifier or resolved path.
 * Literal patterns also match subpaths (`lodash` matches `lodash/get`).
 */
export function matchesForbiddenPattern(pattern: string, candidate: string): boolean {
  const variants = pathVariantsForMatch(candidate);
  for (const variant of variants) {
    if (matchGlob(pattern, variant)) {
      return true;
    }
    if (isLiteralPattern(pattern) && variant.startsWith(`${pattern}/`)) {
      return true;
    }
  }
  return false;
}

export const noForbiddenImportsRule: Rule = {
  id: "no-forbidden-imports",
  description: "Prevent importing configured prohibited modules or dependency paths.",
  defaultSeverity: "error",

  validateOptions(options: unknown): NoForbiddenImportsOptions {
    const raw = assertPlainObject(options, this.id);
    for (const key of Object.keys(raw)) {
      if (key !== "forbidden") {
        throw new Error(
          `Rule "${this.id}" has unknown option "${key}". Allowed options: forbidden.`,
        );
      }
    }
    if (!("forbidden" in raw)) {
      throw new Error(`Rule "${this.id}" requires options.forbidden (array of glob patterns).`);
    }
    assertStringArray(raw["forbidden"], this.id, "forbidden");
    return { forbidden: [...raw["forbidden"]] };
  },

  evaluate(context: RuleContext): Finding[] {
    const options = context.options as NoForbiddenImportsOptions;
    const changed = new Set(
      context.changeSet.files.filter((file) => file.kind !== "deleted").map((file) => file.path),
    );
    const findings: Finding[] = [];

    for (const file of context.analysis.files) {
      if (!changed.has(file.filePath)) {
        continue;
      }
      for (const reference of file.imports) {
        const candidates = [reference.specifier];
        if (reference.resolvedPath !== undefined) {
          candidates.push(reference.resolvedPath);
        }
        const matched = candidates.find((candidate) =>
          options.forbidden.some((pattern) => matchesForbiddenPattern(pattern, candidate)),
        );
        if (matched === undefined) {
          continue;
        }
        const finding: Finding = {
          ruleId: this.id,
          severity: context.severity,
          filePath: file.filePath,
          message: `Forbidden import "${reference.specifier}" matches policy pattern.`,
          suggestion: "Remove the import or adjust no-forbidden-imports options.forbidden.",
        };
        if (reference.location.line !== undefined || reference.location.column !== undefined) {
          finding.location = { ...reference.location };
        }
        findings.push(finding);
      }
    }

    return findings;
  },
};
