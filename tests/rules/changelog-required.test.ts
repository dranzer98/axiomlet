import { describe, expect, it } from "vitest";
import type { Finding, RuleContext } from "../../src/index.js";
import { changelogRequiredRule } from "../../src/rules/index.js";

describe("changelog-required", () => {
  it("validates options and applies defaults", () => {
    expect(changelogRequiredRule.validateOptions({})).toEqual({
      paths: ["CHANGELOG.md"],
      when: ["**"],
      ignore: [],
    });
    expect(() => changelogRequiredRule.validateOptions({ paths: [], when: ["src/**"] })).toThrow(
      /paths/,
    );
  });

  it("requires changelog in the change set when triggers match", () => {
    const findings = changelogRequiredRule.evaluate({
      repositoryRoot: "/repo",
      changeSet: {
        files: [
          { path: "src/a.ts", kind: "modified" },
          { path: "README.md", kind: "modified" },
        ],
      },
      options: changelogRequiredRule.validateOptions({
        when: ["src/**"],
        ignore: ["README.md"],
      }),
      severity: "error",
      analysis: { files: [] },
    } satisfies RuleContext) as Finding[];

    expect(findings).toHaveLength(1);
    expect(findings[0]?.filePath).toBe("src/a.ts");
    expect(findings[0]?.message).toMatch(/CHANGELOG\.md/);
  });

  it("passes when changelog is included", () => {
    const findings = changelogRequiredRule.evaluate({
      repositoryRoot: "/repo",
      changeSet: {
        files: [
          { path: "src/a.ts", kind: "modified" },
          { path: "CHANGELOG.md", kind: "modified" },
        ],
      },
      options: changelogRequiredRule.validateOptions({}),
      severity: "error",
      analysis: { files: [] },
    } satisfies RuleContext) as Finding[];

    expect(findings).toHaveLength(0);
  });
});
