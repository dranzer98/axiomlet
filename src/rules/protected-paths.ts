import type { Finding, Rule, RuleContext } from "../core/types.js";
import { matchAnyGlob } from "../shared/glob.js";
import { assertPlainObject, assertStringArray } from "./helpers.js";

export interface ProtectedPathsOptions {
  paths: string[];
}

export const protectedPathsRule: Rule = {
  id: "protected-paths",
  description: "Detect modifications to protected files or directories.",
  defaultSeverity: "warning",

  validateOptions(options: unknown): ProtectedPathsOptions {
    const raw = assertPlainObject(options, this.id);
    for (const key of Object.keys(raw)) {
      if (key !== "paths") {
        throw new Error(`Rule "${this.id}" has unknown option "${key}". Allowed options: paths.`);
      }
    }
    if (!("paths" in raw)) {
      throw new Error(`Rule "${this.id}" requires options.paths (array of glob patterns).`);
    }
    assertStringArray(raw["paths"], this.id, "paths");
    return { paths: [...raw["paths"]] };
  },

  evaluate(context: RuleContext): Finding[] {
    const options = context.options as ProtectedPathsOptions;
    const findings: Finding[] = [];

    for (const file of context.changeSet.files) {
      const matchedPath = matchAnyGlob(options.paths, file.path)
        ? file.path
        : file.previousPath !== undefined && matchAnyGlob(options.paths, file.previousPath)
          ? file.previousPath
          : undefined;
      if (matchedPath === undefined) {
        continue;
      }
      findings.push({
        ruleId: this.id,
        severity: context.severity,
        filePath: file.path,
        message: `Protected path "${matchedPath}" was ${file.kind}.`,
        suggestion: "Avoid changing protected paths, or update protected-paths options.paths.",
      });
    }

    return findings;
  },
};
