import { describe, expect, it } from "vitest";
import type { AnalysisResult, ChangeSet, Finding, RuleContext } from "../../src/index.js";
import { noForbiddenImportsRule } from "../../src/rules/index.js";

function context(partial: {
  changeSet: ChangeSet;
  analysis: AnalysisResult;
  options?: unknown;
}): RuleContext {
  return {
    repositoryRoot: "/repo",
    changeSet: partial.changeSet,
    options: noForbiddenImportsRule.validateOptions(
      partial.options ?? { forbidden: ["@app/infrastructure/*", "lodash"] },
    ),
    severity: "error",
    analysis: partial.analysis,
  };
}

describe("no-forbidden-imports", () => {
  it("validates options", () => {
    expect(() => noForbiddenImportsRule.validateOptions({})).toThrow(/forbidden/);
    expect(() => noForbiddenImportsRule.validateOptions({ forbidden: "x" })).toThrow(/array/);
  });

  it("flags forbidden specifiers on changed files only", () => {
    const findings = noForbiddenImportsRule.evaluate(
      context({
        changeSet: {
          files: [
            { path: "src/a.ts", kind: "modified" },
            { path: "src/b.ts", kind: "modified" },
          ],
        },
        analysis: {
          files: [
            {
              filePath: "src/a.ts",
              languageId: "typescript",
              imports: [
                { specifier: "@app/infrastructure/db", location: { line: 1, column: 10 } },
                { specifier: "./local", location: { line: 2, column: 1 } },
              ],
            },
            {
              filePath: "src/b.ts",
              languageId: "typescript",
              imports: [{ specifier: "lodash", location: { line: 1, column: 1 } }],
            },
            {
              filePath: "src/c.ts",
              languageId: "typescript",
              imports: [{ specifier: "lodash", location: { line: 1, column: 1 } }],
            },
          ],
        },
      }),
    ) as Finding[];

    expect(findings).toHaveLength(2);
    expect(findings.map((f) => f.filePath).sort()).toEqual(["src/a.ts", "src/b.ts"]);
    expect(findings.every((f) => f.ruleId === "no-forbidden-imports")).toBe(true);
  });

  it("treats literal package names as matching subpath imports", () => {
    const findings = noForbiddenImportsRule.evaluate(
      context({
        changeSet: { files: [{ path: "src/a.ts", kind: "modified" }] },
        options: { forbidden: ["lodash"] },
        analysis: {
          files: [
            {
              filePath: "src/a.ts",
              languageId: "javascript",
              imports: [
                { specifier: "lodash/get", location: { line: 1, column: 1 } },
                { specifier: "lodash-es", location: { line: 2, column: 1 } },
              ],
            },
          ],
        },
      }),
    ) as Finding[];

    expect(findings).toHaveLength(1);
    expect(findings[0]?.message).toMatch(/lodash\/get/);
  });
});
