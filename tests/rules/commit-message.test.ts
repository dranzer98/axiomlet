import { describe, expect, it } from "vitest";
import type { Finding, RuleContext } from "../../src/index.js";
import { COMMIT_MESSAGE_FINDING_PATH, commitMessageRule } from "../../src/rules/index.js";

describe("commit-message", () => {
  it("validates options", () => {
    expect(() => commitMessageRule.validateOptions({})).toThrow(/subjectPattern/);
    expect(() => commitMessageRule.validateOptions({ subjectPattern: "[" })).toThrow(/RegExp/);
    expect(() =>
      commitMessageRule.validateOptions({
        subjectPattern: "^feat:",
        maxSubjectLength: 0,
      }),
    ).toThrow(/maxSubjectLength/);
  });

  it("returns no findings without commit subjects when --base is set", () => {
    const findings = commitMessageRule.evaluate({
      repositoryRoot: "/repo",
      changeSet: { files: [], baseRef: "abc" },
      options: commitMessageRule.validateOptions({
        subjectPattern: "^feat:",
      }),
      severity: "error",
      analysis: { files: [] },
    } satisfies RuleContext) as Finding[];
    expect(findings).toHaveLength(0);
  });

  it("emits a finding when --base is absent", () => {
    const findings = commitMessageRule.evaluate({
      repositoryRoot: "/repo",
      changeSet: { files: [] },
      options: commitMessageRule.validateOptions({
        subjectPattern: "^feat:",
      }),
      severity: "error",
      analysis: { files: [] },
    } satisfies RuleContext) as Finding[];
    expect(findings).toHaveLength(1);
    expect(findings[0]?.filePath).toBe(COMMIT_MESSAGE_FINDING_PATH);
    expect(findings[0]?.message).toMatch(/requires --base/);
  });

  it("flags subjects that fail pattern, length, or forbidden prefixes", () => {
    const findings = commitMessageRule.evaluate({
      repositoryRoot: "/repo",
      changeSet: { files: [], baseRef: "abc" },
      options: commitMessageRule.validateOptions({
        subjectPattern: "^(feat|fix)(\\(.+\\))?: .+",
        maxSubjectLength: 20,
        forbidPrefixes: ["WIP"],
      }),
      severity: "error",
      analysis: { files: [] },
      commitSubjects: [
        "WIP: temporary",
        "feat: a very long subject line that exceeds the limit",
        "docs: update readme",
      ],
    } satisfies RuleContext) as Finding[];

    expect(findings.length).toBeGreaterThanOrEqual(3);
    expect(findings.every((f) => f.filePath === COMMIT_MESSAGE_FINDING_PATH)).toBe(true);
    expect(findings.some((f) => /forbidden prefix/.test(f.message))).toBe(true);
    expect(findings.some((f) => /maxSubjectLength/.test(f.message))).toBe(true);
    expect(findings.some((f) => /does not match required pattern/.test(f.message))).toBe(true);
  });
});
