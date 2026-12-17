import { dependencyPathFromReference, formatDependencyPath } from "../core/dependency-paths.js";
import type { Finding, Rule, RuleContext } from "../core/types.js";
import { matchGlob } from "../shared/glob.js";
import { pathVariantsForMatch } from "../shared/path-variants.js";
import { assertPlainObject, assertStringArray } from "./helpers.js";

export interface NoForbiddenImportsOptions {
  forbidden: string[];
  /**
   * When true (default), skip `import type` / type-only bindings.
   * Set false to enforce forbidden patterns on type-only imports too.
   */
  ignoreTypeOnly: boolean;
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

function assertBoolean(value: unknown, ruleId: string, field: string): asserts value is boolean {
  if (typeof value !== "boolean") {
    throw new Error(`Rule "${ruleId}" options.${field} must be a boolean.`);
  }
}

export const noForbiddenImportsRule: Rule = {
  id: "no-forbidden-imports",
  description: "Prevent importing configured prohibited modules or dependency paths.",
  defaultSeverity: "error",

  validateOptions(options: unknown): NoForbiddenImportsOptions {
    const raw = assertPlainObject(options, this.id);
    for (const key of Object.keys(raw)) {
      if (key !== "forbidden" && key !== "ignoreTypeOnly") {
        throw new Error(
          `Rule "${this.id}" has unknown option "${key}". Allowed options: forbidden, ignoreTypeOnly.`,
        );
      }
    }
    if (!("forbidden" in raw)) {
      throw new Error(`Rule "${this.id}" requires options.forbidden (array of glob patterns).`);
    }
    assertStringArray(raw["forbidden"], this.id, "forbidden");
    let ignoreTypeOnly = true;
    if ("ignoreTypeOnly" in raw) {
      assertBoolean(raw["ignoreTypeOnly"], this.id, "ignoreTypeOnly");
      ignoreTypeOnly = raw["ignoreTypeOnly"];
    }
    return { forbidden: [...raw["forbidden"]], ignoreTypeOnly };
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
        if (options.ignoreTypeOnly && reference.isTypeOnly === true) {
          continue;
        }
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
        const dependencyPath = dependencyPathFromReference(file.filePath, reference);
        const via =
          dependencyPath !== undefined && dependencyPath.length > 2
            ? ` path: ${formatDependencyPath(dependencyPath)}${
                reference.viaReExport === true ? " (re-export)" : ""
              }`
            : reference.viaReExport === true
              ? ` (via re-export from "${reference.specifier}")`
              : "";
        const finding: Finding = {
          ruleId: this.id,
          severity: context.severity,
          filePath: file.filePath,
          message: `Forbidden import "${reference.specifier}" matches policy pattern${via}.`,
          suggestion: "Remove the import or adjust no-forbidden-imports options.forbidden.",
        };
        if (dependencyPath !== undefined && dependencyPath.length > 2) {
          finding.dependencyPath = dependencyPath;
        }
        if (reference.location.line !== undefined || reference.location.column !== undefined) {
          finding.location = { ...reference.location };
        }
        findings.push(finding);
      }
    }

    return findings;
  },
};
