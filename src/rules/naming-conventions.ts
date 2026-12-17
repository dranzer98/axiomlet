import path from "node:path";
import type { Finding, Rule, RuleContext } from "../core/types.js";
import { matchAnyGlob } from "../shared/glob.js";
import { assertPlainObject, isPlainObject } from "./helpers.js";

export type NamingStyle = "kebab-case" | "snake_case" | "camelCase" | "PascalCase";

export interface NamingConventionRule {
  paths: string[];
  style?: NamingStyle;
  /** Applied to the full basename including extension. */
  regex?: string;
}

export interface NamingConventionsOptions {
  rules: NamingConventionRule[];
}

const STYLE_PATTERNS: Record<NamingStyle, RegExp> = {
  "kebab-case": /^[a-z0-9]+(-[a-z0-9]+)*$/,
  snake_case: /^[a-z0-9]+(_[a-z0-9]+)*$/,
  camelCase: /^[a-z][a-zA-Z0-9]*$/,
  PascalCase: /^[A-Z][a-zA-Z0-9]*$/,
};

const STYLE_VALUES = new Set<string>(Object.keys(STYLE_PATTERNS));

function basenameWithoutExtension(filePath: string): string {
  const base = path.posix.basename(filePath.replaceAll("\\", "/"));
  const dot = base.lastIndexOf(".");
  if (dot <= 0) {
    return base;
  }
  return base.slice(0, dot);
}

function fullBasename(filePath: string): string {
  return path.posix.basename(filePath.replaceAll("\\", "/"));
}

export function matchesNamingStyle(name: string, style: NamingStyle): boolean {
  return STYLE_PATTERNS[style].test(name);
}

export const namingConventionsRule: Rule = {
  id: "naming-conventions",
  description: "Enforce basename naming styles or regexes for matching paths.",
  defaultSeverity: "error",

  validateOptions(options: unknown): NamingConventionsOptions {
    const raw = assertPlainObject(options, this.id);
    for (const key of Object.keys(raw)) {
      if (key !== "rules") {
        throw new Error(`Rule "${this.id}" has unknown option "${key}". Allowed options: rules.`);
      }
    }
    if (!("rules" in raw)) {
      throw new Error(`Rule "${this.id}" requires options.rules (array of naming rules).`);
    }
    const rulesRaw = raw["rules"];
    if (!Array.isArray(rulesRaw) || rulesRaw.length === 0) {
      throw new Error(`Rule "${this.id}" options.rules must be a non-empty array.`);
    }

    const rules: NamingConventionRule[] = [];
    for (let i = 0; i < rulesRaw.length; i += 1) {
      const entry = rulesRaw[i];
      if (!isPlainObject(entry)) {
        throw new Error(`Rule "${this.id}" options.rules[${i}] must be a mapping.`);
      }
      for (const key of Object.keys(entry)) {
        if (key !== "paths" && key !== "style" && key !== "regex") {
          throw new Error(
            `Rule "${this.id}" options.rules[${i}] has unknown key "${key}". Allowed: paths, style, regex.`,
          );
        }
      }
      const pathsRaw = entry["paths"];
      if (!Array.isArray(pathsRaw) || pathsRaw.length === 0) {
        throw new Error(
          `Rule "${this.id}" options.rules[${i}].paths must be a non-empty array of strings.`,
        );
      }
      for (let j = 0; j < pathsRaw.length; j += 1) {
        if (typeof pathsRaw[j] !== "string" || (pathsRaw[j] as string).trim().length === 0) {
          throw new Error(
            `Rule "${this.id}" options.rules[${i}].paths[${j}] must be a non-empty string.`,
          );
        }
      }

      const hasStyle = "style" in entry;
      const hasRegex = "regex" in entry;
      if (hasStyle === hasRegex) {
        throw new Error(
          `Rule "${this.id}" options.rules[${i}] requires exactly one of style or regex.`,
        );
      }

      const rule: NamingConventionRule = {
        paths: [...(pathsRaw as string[])],
      };

      if (hasStyle) {
        const style = entry["style"];
        if (typeof style !== "string" || !STYLE_VALUES.has(style)) {
          throw new Error(
            `Rule "${this.id}" options.rules[${i}].style must be one of: kebab-case, snake_case, camelCase, PascalCase.`,
          );
        }
        rule.style = style as NamingStyle;
      }

      if (hasRegex) {
        const regex = entry["regex"];
        if (typeof regex !== "string" || regex.trim().length === 0) {
          throw new Error(
            `Rule "${this.id}" options.rules[${i}].regex must be a non-empty string.`,
          );
        }
        try {
          // Validate the pattern compiles.
          new RegExp(regex);
        } catch (error) {
          const message = error instanceof Error ? error.message : String(error);
          throw new Error(`Rule "${this.id}" options.rules[${i}].regex is invalid: ${message}`, {
            cause: error,
          });
        }
        rule.regex = regex;
      }

      rules.push(rule);
    }

    return { rules };
  },

  evaluate(context: RuleContext): Finding[] {
    const options = context.options as NamingConventionsOptions;
    const findings: Finding[] = [];
    const files = [...context.changeSet.files]
      .filter((file) => file.kind !== "deleted")
      .sort((a, b) => a.path.localeCompare(b.path));

    for (const file of files) {
      for (const rule of options.rules) {
        if (!matchAnyGlob(rule.paths, file.path)) {
          continue;
        }
        if (rule.style !== undefined) {
          const name = basenameWithoutExtension(file.path);
          if (matchesNamingStyle(name, rule.style)) {
            continue;
          }
          findings.push({
            ruleId: this.id,
            severity: context.severity,
            filePath: file.path,
            message: `Basename "${name}" does not match naming style "${rule.style}".`,
            suggestion: `Rename the file to ${rule.style}, or adjust naming-conventions rules.`,
          });
          continue;
        }
        if (rule.regex !== undefined) {
          const name = fullBasename(file.path);
          const pattern = new RegExp(rule.regex);
          if (pattern.test(name)) {
            continue;
          }
          findings.push({
            ruleId: this.id,
            severity: context.severity,
            filePath: file.path,
            message: `Basename "${name}" does not match naming regex /${rule.regex}/.`,
            suggestion: "Rename the file, or adjust naming-conventions rules.",
          });
        }
      }
    }

    return findings;
  },
};
