import { describe, expect, it } from "vitest";
import type { Finding, RuleContext } from "../../src/index.js";
import { protectedPathsRule } from "../../src/rules/index.js";

describe("protected-paths", () => {
  it("flags protected path changes including renames and deletes", () => {
    const options = protectedPathsRule.validateOptions({
      paths: ["src/generated/**", "LOCK"],
    });
    const context: RuleContext = {
      repositoryRoot: "/repo",
      changeSet: {
        files: [
          { path: "src/generated/a.ts", kind: "modified" },
          { path: "src/app.ts", kind: "modified" },
          {
            path: "src/other.ts",
            kind: "renamed",
            previousPath: "src/generated/old.ts",
          },
          { path: "LOCK", kind: "deleted" },
        ],
      },
      options,
      severity: "warning",
      analysis: { files: [] },
    };

    const findings = protectedPathsRule.evaluate(context) as Finding[];
    expect(findings).toHaveLength(3);
    expect(findings.map((f) => f.filePath).sort()).toEqual([
      "LOCK",
      "src/generated/a.ts",
      "src/other.ts",
    ]);
    expect(findings.every((f) => f.severity === "warning")).toBe(true);
  });
});
