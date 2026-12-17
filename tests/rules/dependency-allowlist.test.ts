import { describe, expect, it } from "vitest";
import type { AnalysisResult, ChangeSet, Finding, RuleContext } from "../../src/index.js";
import { dependencyAllowlistRule } from "../../src/rules/index.js";

function context(partial: {
  changeSet: ChangeSet;
  analysis: AnalysisResult;
  options?: unknown;
}): RuleContext {
  return {
    repositoryRoot: "/repo",
    changeSet: partial.changeSet,
    options: dependencyAllowlistRule.validateOptions(
      partial.options ?? { allowed: ["./**", "@app/**"] },
    ),
    severity: "error",
    analysis: partial.analysis,
  };
}

describe("dependency-allowlist", () => {
  it("validates options", () => {
    expect(() => dependencyAllowlistRule.validateOptions({})).toThrow(/allowed/);
    expect(() => dependencyAllowlistRule.validateOptions({ allowed: [] })).toThrow(/non-empty/);
    expect(() =>
      dependencyAllowlistRule.validateOptions({ allowed: ["./a"], extra: true }),
    ).toThrow(/unknown option/);
  });

  it("flags imports outside the allowlist on changed files", () => {
    const findings = dependencyAllowlistRule.evaluate(
      context({
        changeSet: { files: [{ path: "src/a.ts", kind: "modified" }] },
        options: { allowed: ["./**"], paths: ["src/**"] },
        analysis: {
          files: [
            {
              filePath: "src/a.ts",
              languageId: "typescript",
              imports: [
                {
                  specifier: "./local",
                  resolvedPath: "src/local.ts",
                  location: { line: 1, column: 1 },
                },
                { specifier: "lodash", location: { line: 2, column: 1 } },
              ],
            },
          ],
        },
      }),
    ) as Finding[];

    expect(findings).toHaveLength(1);
    expect(findings[0]?.message).toMatch(/lodash/);
  });

  it("skips type-only imports by default", () => {
    const findings = dependencyAllowlistRule.evaluate(
      context({
        changeSet: { files: [{ path: "src/a.ts", kind: "modified" }] },
        options: { allowed: ["./**"] },
        analysis: {
          files: [
            {
              filePath: "src/a.ts",
              languageId: "typescript",
              imports: [
                {
                  specifier: "lodash",
                  isTypeOnly: true,
                  location: { line: 1, column: 1 },
                },
              ],
            },
          ],
        },
      }),
    ) as Finding[];
    expect(findings).toHaveLength(0);
  });
});
