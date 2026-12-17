import { describe, expect, it } from "vitest";
import type { Finding, RuleContext } from "../../src/index.js";
import { noCircularDependenciesRule } from "../../src/rules/index.js";

describe("no-circular-dependencies", () => {
  it("rejects unknown options", () => {
    expect(() => noCircularDependenciesRule.validateOptions({ extra: true })).toThrow(
      /does not accept/,
    );
  });

  it("reports cycles that touch the change set with stable ordering", () => {
    const options = noCircularDependenciesRule.validateOptions({});
    const context: RuleContext = {
      repositoryRoot: "/repo",
      changeSet: { files: [{ path: "src/a.ts", kind: "modified" }] },
      options,
      severity: "error",
      analysis: {
        files: [
          {
            filePath: "src/a.ts",
            languageId: "typescript",
            imports: [
              {
                specifier: "./b.js",
                resolvedPath: "src/b.js",
                location: { line: 1, column: 1 },
              },
            ],
          },
          {
            filePath: "src/b.ts",
            languageId: "typescript",
            imports: [
              {
                specifier: "./a.js",
                resolvedPath: "src/a.js",
                location: { line: 1, column: 1 },
              },
            ],
          },
          {
            filePath: "src/c.ts",
            languageId: "typescript",
            imports: [
              {
                specifier: "./d.js",
                resolvedPath: "src/d.js",
                location: { line: 1, column: 1 },
              },
            ],
          },
          {
            filePath: "src/d.ts",
            languageId: "typescript",
            imports: [
              {
                specifier: "./c.js",
                resolvedPath: "src/c.js",
                location: { line: 1, column: 1 },
              },
            ],
          },
        ],
      },
    };

    const findings = noCircularDependenciesRule.evaluate(context) as Finding[];
    expect(findings).toHaveLength(1);
    expect(findings[0]?.filePath).toBe("src/a.ts");
    expect(findings[0]?.message).toMatch(/src\/a\.ts -> src\/b\.ts -> src\/a\.ts/);
  });
});
