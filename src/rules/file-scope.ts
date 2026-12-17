import type { Finding, Rule, RuleContext } from "../core/types.js";
import { matchAnyGlob } from "../shared/glob.js";
import { assertPlainObject, assertStringArray } from "./helpers.js";

/**
 * Restrict which paths may change in a check run.
 *
 * - `allow`: when non-empty, every changed path must match at least one pattern.
 * - `deny`: when non-empty, changed paths matching any pattern are violations.
 * At least one of `allow` or `deny` is required.
 */
export interface FileScopeOptions {
  allow: string[];
  deny: string[];
}

function pathsToCheck(file: { path: string; previousPath?: string }): string[] {
  const paths = [file.path];
  if (file.previousPath !== undefined && file.previousPath !== file.path) {
    paths.push(file.previousPath);
  }
  return paths;
}

export const fileScopeRule: Rule = {
  id: "file-scope",
  description: "Restrict which paths may change according to configured policies.",
  defaultSeverity: "error",

  validateOptions(options: unknown): FileScopeOptions {
    const raw = assertPlainObject(options, this.id);
    for (const key of Object.keys(raw)) {
      if (key !== "allow" && key !== "deny") {
        throw new Error(
          `Rule "${this.id}" has unknown option "${key}". Allowed options: allow, deny.`,
        );
      }
    }

    let allow: string[] = [];
    let deny: string[] = [];
    if ("allow" in raw) {
      assertStringArray(raw["allow"], this.id, "allow");
      allow = [...raw["allow"]];
    }
    if ("deny" in raw) {
      assertStringArray(raw["deny"], this.id, "deny");
      deny = [...raw["deny"]];
    }

    if (allow.length === 0 && deny.length === 0) {
      throw new Error(
        `Rule "${this.id}" requires at least one of options.allow or options.deny (non-empty arrays).`,
      );
    }

    return { allow, deny };
  },

  evaluate(context: RuleContext): Finding[] {
    const options = context.options as FileScopeOptions;
    const findings: Finding[] = [];

    const files = [...context.changeSet.files].sort((a, b) => a.path.localeCompare(b.path));
    for (const file of files) {
      for (const candidate of pathsToCheck(file)) {
        const denied = options.deny.length > 0 && matchAnyGlob(options.deny, candidate);
        const outsideAllow = options.allow.length > 0 && !matchAnyGlob(options.allow, candidate);

        if (!denied && !outsideAllow) {
          continue;
        }

        const reason = denied
          ? `Path "${candidate}" is denied by file-scope policy.`
          : `Path "${candidate}" is outside the allowed file-scope.`;

        findings.push({
          ruleId: this.id,
          severity: context.severity,
          filePath: file.path,
          message: reason,
          suggestion: denied
            ? "Remove the change, or adjust file-scope options.deny."
            : "Remove the change, or adjust file-scope options.allow.",
        });
      }
    }

    return findings;
  },
};
