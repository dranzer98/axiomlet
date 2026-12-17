import type { Finding, Rule, RuleContext } from "../core/types.js";
import { matchAnyGlob, matchGlob } from "../shared/glob.js";
import { assertPlainObject, assertStringArray } from "./helpers.js";

export interface ChangelogRequiredOptions {
  /** Repository-relative changelog paths that must appear in the change set. */
  paths: string[];
  /** Globs that trigger the requirement when matched by a changed path. */
  when: string[];
  /** Changed paths matching these globs do not trigger the requirement. */
  ignore: string[];
}

const DEFAULT_PATHS = ["CHANGELOG.md"];
const DEFAULT_WHEN = ["**"];

function isActiveChange(kind: string): boolean {
  return kind === "added" || kind === "modified" || kind === "renamed";
}

export const changelogRequiredRule: Rule = {
  id: "changelog-required",
  description:
    "Require a changelog path to be included in the change set when matching paths change.",
  defaultSeverity: "error",

  validateOptions(options: unknown): ChangelogRequiredOptions {
    const raw = assertPlainObject(options, this.id);
    for (const key of Object.keys(raw)) {
      if (key !== "paths" && key !== "when" && key !== "ignore") {
        throw new Error(
          `Rule "${this.id}" has unknown option "${key}". Allowed options: paths, when, ignore.`,
        );
      }
    }

    let paths = [...DEFAULT_PATHS];
    if ("paths" in raw) {
      assertStringArray(raw["paths"], this.id, "paths");
      if ((raw["paths"] as string[]).length === 0) {
        throw new Error(`Rule "${this.id}" options.paths must be a non-empty array when set.`);
      }
      paths = [...(raw["paths"] as string[])];
    }

    let when = [...DEFAULT_WHEN];
    if ("when" in raw) {
      assertStringArray(raw["when"], this.id, "when");
      if ((raw["when"] as string[]).length === 0) {
        throw new Error(`Rule "${this.id}" options.when must be a non-empty array when set.`);
      }
      when = [...(raw["when"] as string[])];
    }

    let ignore: string[] = [];
    if ("ignore" in raw) {
      assertStringArray(raw["ignore"], this.id, "ignore");
      ignore = [...(raw["ignore"] as string[])];
    }

    return { paths, when, ignore };
  },

  evaluate(context: RuleContext): Finding[] {
    const options = context.options as ChangelogRequiredOptions;
    const changelogSet = new Set(options.paths.map((p) => p.replaceAll("\\", "/")));

    const activeFiles = context.changeSet.files
      .filter((file) => isActiveChange(file.kind))
      .map((file) => file.path.replaceAll("\\", "/"))
      .sort((a, b) => a.localeCompare(b));

    const changelogPresent = activeFiles.some((filePath) => changelogSet.has(filePath));
    if (changelogPresent) {
      return [];
    }

    const triggers = activeFiles.filter((filePath) => {
      if (changelogSet.has(filePath)) {
        return false;
      }
      if (options.ignore.length > 0 && matchAnyGlob(options.ignore, filePath)) {
        return false;
      }
      return options.when.some((pattern) => matchGlob(pattern, filePath));
    });

    if (triggers.length === 0) {
      return [];
    }

    const missing = options.paths.join(", ");
    return [
      {
        ruleId: this.id,
        severity: context.severity,
        filePath: triggers[0]!,
        message: `Change set requires changelog update (${missing}).`,
        suggestion: `Include ${missing} in the same change set, or adjust changelog-required when/ignore.`,
      },
    ];
  },
};
