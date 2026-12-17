import { describe, expect, it } from "vitest";
import type { AnalysisResult, ChangeSet, Finding, RuleContext } from "../../src/index.js";
import {
  findCyclesTouching,
  noCircularDependenciesRule,
  normalizeCycle,
} from "../../src/rules/no-circular-dependencies.js";

function context(partial: {
  changeSet: ChangeSet;
  analysis: AnalysisResult;
  options?: unknown;
}): RuleContext {
  return {
    repositoryRoot: "/repo",
    changeSet: partial.changeSet,
    options: noCircularDependenciesRule.validateOptions(partial.options ?? {}),
    severity: "error",
    analysis: partial.analysis,
  };
}

describe("no-circular-dependencies", () => {
  it("normalizes cycles to a stable rotation", () => {
    expect(normalizeCycle(["c", "a", "b"])).toEqual(["a", "b", "c"]);
  });

  it("detects a simple cycle touching a changed file", () => {
    const findings = noCircularDependenciesRule.evaluate(
      context({
        changeSet: { files: [{ path: "src/a.ts", kind: "modified" }] },
        analysis: {
          files: [
            {
              filePath: "src/a.ts",
              languageId: "typescript",
              imports: [
                { specifier: "./b", resolvedPath: "src/b.ts", location: { line: 1, column: 1 } },
              ],
            },
            {
              filePath: "src/b.ts",
              languageId: "typescript",
              imports: [
                { specifier: "./a", resolvedPath: "src/a.ts", location: { line: 1, column: 1 } },
              ],
            },
          ],
        },
      }),
    ) as Finding[];

    expect(findings).toHaveLength(1);
    expect(findings[0]?.filePath).toBe("src/a.ts");
    expect(findings[0]?.message).toMatch(/src\/a\.ts -> src\/b\.ts -> src\/a\.ts/);
  });

  it("ignores cycles that do not touch changed files", () => {
    const findings = noCircularDependenciesRule.evaluate(
      context({
        changeSet: { files: [{ path: "src/c.ts", kind: "modified" }] },
        analysis: {
          files: [
            {
              filePath: "src/a.ts",
              languageId: "typescript",
              imports: [
                { specifier: "./b", resolvedPath: "src/b.ts", location: { line: 1, column: 1 } },
              ],
            },
            {
              filePath: "src/b.ts",
              languageId: "typescript",
              imports: [
                { specifier: "./a", resolvedPath: "src/a.ts", location: { line: 1, column: 1 } },
              ],
            },
            {
              filePath: "src/c.ts",
              languageId: "typescript",
              imports: [],
            },
          ],
        },
      }),
    ) as Finding[];
    expect(findings).toHaveLength(0);
  });

  it("skips type-only edges by default", () => {
    const cycles = findCyclesTouching(
      [
        {
          filePath: "src/a.ts",
          languageId: "typescript",
          imports: [
            {
              specifier: "./b",
              resolvedPath: "src/b.ts",
              isTypeOnly: true,
              location: { line: 1, column: 1 },
            },
          ],
        },
        {
          filePath: "src/b.ts",
          languageId: "typescript",
          imports: [
            { specifier: "./a", resolvedPath: "src/a.ts", location: { line: 1, column: 1 } },
          ],
        },
      ],
      new Set(["src/a.ts"]),
      true,
    );
    expect(cycles).toHaveLength(0);
  });
});
