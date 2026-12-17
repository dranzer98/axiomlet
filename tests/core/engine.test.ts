import { describe, expect, it } from "vitest";
import { compareFindings, createPolicyEngine } from "../../src/core/index.js";
import { protectedPathsRule, noForbiddenImportsRule } from "../../src/rules/index.js";

describe("createPolicyEngine", () => {
  it("evaluates enabled rules and returns deterministically ordered findings", async () => {
    const engine = createPolicyEngine();
    const result = await engine.check({
      repositoryRoot: "/repo",
      changeSet: {
        files: [
          { path: "src/generated/x.ts", kind: "modified" },
          { path: "src/app.ts", kind: "modified" },
        ],
      },
      analysis: {
        files: [
          {
            filePath: "src/app.ts",
            languageId: "typescript",
            imports: [
              {
                specifier: "lodash",
                location: { line: 3, column: 1 },
              },
              {
                specifier: "forbidden-lib",
                location: { line: 1, column: 1 },
              },
            ],
          },
        ],
      },
      rules: [
        {
          rule: protectedPathsRule,
          options: protectedPathsRule.validateOptions({ paths: ["src/generated/**"] }),
          severity: "warning",
        },
        {
          rule: noForbiddenImportsRule,
          options: noForbiddenImportsRule.validateOptions({
            forbidden: ["lodash", "forbidden-lib"],
          }),
          severity: "error",
        },
      ],
    });

    expect(result.findings.length).toBe(3);
    const sorted = [...result.findings].sort(compareFindings);
    expect(result.findings).toEqual(sorted);
    expect(result.findings.map((f) => f.ruleId)).toEqual([
      "no-forbidden-imports",
      "no-forbidden-imports",
      "protected-paths",
    ]);
  });
});
