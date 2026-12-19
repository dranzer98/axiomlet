import type { Finding, Rule, RuleContext } from "../core/types.js";
import { assertPlainObject, assertStringArray } from "./helpers.js";

/** Stable synthetic path so reporters and suppressions can target commit findings. */
export const COMMIT_MESSAGE_FINDING_PATH = ".git/commit-message";

export interface CommitMessageOptions {
  /** RegExp source; every commit subject in the change-set range must match. */
  subjectPattern: string;
  /** When set, subjects longer than this length fail. */
  maxSubjectLength?: number;
  /** Case-sensitive subject prefixes that are not allowed. */
  forbidPrefixes: string[];
}

export const commitMessageRule: Rule = {
  id: "commit-message",
  description:
    "Enforce commit subject policies for commits in the change-set range (requires --base).",
  defaultSeverity: "error",

  validateOptions(options: unknown): CommitMessageOptions {
    const raw = assertPlainObject(options, this.id);
    for (const key of Object.keys(raw)) {
      if (key !== "subjectPattern" && key !== "maxSubjectLength" && key !== "forbidPrefixes") {
        throw new Error(
          `Rule "${this.id}" has unknown option "${key}". Allowed options: subjectPattern, maxSubjectLength, forbidPrefixes.`,
        );
      }
    }
    if (!("subjectPattern" in raw) || typeof raw["subjectPattern"] !== "string") {
      throw new Error(
        `Rule "${this.id}" requires options.subjectPattern (non-empty RegExp source string).`,
      );
    }
    const subjectPattern = (raw["subjectPattern"] as string).trim();
    if (subjectPattern.length === 0) {
      throw new Error(`Rule "${this.id}" options.subjectPattern must be a non-empty string.`);
    }
    try {
      new RegExp(subjectPattern);
    } catch {
      throw new Error(`Rule "${this.id}" options.subjectPattern is not a valid RegExp source.`);
    }

    let maxSubjectLength: number | undefined;
    if ("maxSubjectLength" in raw) {
      const value = raw["maxSubjectLength"];
      if (typeof value !== "number" || !Number.isInteger(value) || value < 1) {
        throw new Error(
          `Rule "${this.id}" options.maxSubjectLength must be a positive integer when set.`,
        );
      }
      maxSubjectLength = value;
    }

    let forbidPrefixes: string[] = [];
    if ("forbidPrefixes" in raw) {
      assertStringArray(raw["forbidPrefixes"], this.id, "forbidPrefixes");
      forbidPrefixes = [...(raw["forbidPrefixes"] as string[])];
    }

    return {
      subjectPattern,
      ...(maxSubjectLength !== undefined ? { maxSubjectLength } : {}),
      forbidPrefixes,
    };
  },

  evaluate(context: RuleContext): Finding[] {
    const options = context.options as CommitMessageOptions;
    if (context.changeSet.baseRef === undefined) {
      return [
        {
          ruleId: this.id,
          severity: context.severity,
          filePath: COMMIT_MESSAGE_FINDING_PATH,
          message:
            "Rule commit-message requires --base so commit subjects can be inspected. Working-tree and --staged checks do not load commit subjects.",
          suggestion:
            "Re-run with --base <ref>, or disable commit-message for checks without --base.",
        },
      ];
    }
    const subjects = context.commitSubjects ?? [];
    if (subjects.length === 0) {
      return [];
    }

    const pattern = new RegExp(options.subjectPattern);
    const findings: Finding[] = [];

    for (const subject of subjects) {
      if (!pattern.test(subject)) {
        findings.push({
          ruleId: this.id,
          severity: context.severity,
          filePath: COMMIT_MESSAGE_FINDING_PATH,
          message: `Commit subject does not match required pattern /${options.subjectPattern}/: "${subject}".`,
          suggestion:
            "Rewrite the commit subject to match subjectPattern, or adjust commit-message options.",
        });
      }
      if (options.maxSubjectLength !== undefined && subject.length > options.maxSubjectLength) {
        findings.push({
          ruleId: this.id,
          severity: context.severity,
          filePath: COMMIT_MESSAGE_FINDING_PATH,
          message: `Commit subject exceeds maxSubjectLength (${options.maxSubjectLength}): "${subject}".`,
          suggestion: "Shorten the commit subject, or raise maxSubjectLength.",
        });
      }
      for (const prefix of options.forbidPrefixes) {
        if (subject.startsWith(prefix)) {
          findings.push({
            ruleId: this.id,
            severity: context.severity,
            filePath: COMMIT_MESSAGE_FINDING_PATH,
            message: `Commit subject starts with forbidden prefix "${prefix}": "${subject}".`,
            suggestion: "Remove the forbidden prefix, or adjust forbidPrefixes.",
          });
        }
      }
    }

    return findings;
  },
};
