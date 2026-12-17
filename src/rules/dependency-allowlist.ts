import { dependencyPathFromReference, formatDependencyPath } from "../core/dependency-paths.js";
import type { Finding, Rule, RuleContext } from "../core/types.js";
import { matchAnyGlob } from "../shared/glob.js";
import { matchesForbiddenPattern } from "./no-forbidden-imports.js";
import { assertBoolean, assertPlainObject, assertStringArray } from "./helpers.js";

export interface DependencyAllowlistOptions {
  /** When non-empty, only files matching these globs are checked. */
  paths: string[];
  allowed: string[];
  /**
   * When true (default), skip `import type` / type-only bindings.
   * Set false to enforce the allowlist on type-only imports too.
   */
  ignoreTypeOnly: boolean;
}

function isAllowed(allowed: readonly string[], candidate: string): boolean {
  return allowed.some((pattern) => matchesForbiddenPattern(pattern, candidate));
}

export const dependencyAllowlistRule: Rule = {
  id: "dependency-allowlist",
  description:
    "Require imports on matching files to match at least one configured allowed pattern.",
  defaultSeverity: "error",

  validateOptions(options: unknown): DependencyAllowlistOptions {
    const raw = assertPlainObject(options, this.id);
    for (const key of Object.keys(raw)) {
      if (key !== "allowed" && key !== "paths" && key !== "ignoreTypeOnly") {
        throw new Error(
          `Rule "${this.id}" has unknown option "${key}". Allowed options: allowed, paths, ignoreTypeOnly.`,
        );
      }
    }
    if (!("allowed" in raw)) {
      throw new Error(`Rule "${this.id}" requires options.allowed (array of glob patterns).`);
    }
    assertStringArray(raw["allowed"], this.id, "allowed");
    if ((raw["allowed"] as string[]).length === 0) {
      throw new Error(`Rule "${this.id}" options.allowed must be a non-empty array.`);
    }

    let paths: string[] = [];
    if ("paths" in raw) {
      assertStringArray(raw["paths"], this.id, "paths");
      paths = [...(raw["paths"] as string[])];
    }

    let ignoreTypeOnly = true;
    if ("ignoreTypeOnly" in raw) {
      assertBoolean(raw["ignoreTypeOnly"], this.id, "ignoreTypeOnly");
      ignoreTypeOnly = raw["ignoreTypeOnly"];
    }

    return { allowed: [...(raw["allowed"] as string[])], paths, ignoreTypeOnly };
  },

  evaluate(context: RuleContext): Finding[] {
    const options = context.options as DependencyAllowlistOptions;
    const changed = new Set(
      context.changeSet.files.filter((file) => file.kind !== "deleted").map((file) => file.path),
    );
    const findings: Finding[] = [];

    for (const file of context.analysis.files) {
      if (!changed.has(file.filePath)) {
        continue;
      }
      if (options.paths.length > 0 && !matchAnyGlob(options.paths, file.filePath)) {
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
        if (candidates.some((candidate) => isAllowed(options.allowed, candidate))) {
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
          message: `Import "${reference.specifier}" is not on the dependency allowlist${via}.`,
          suggestion: "Add an allowed pattern, or remove the import.",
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
