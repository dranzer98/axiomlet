import { describe, expect, it } from "vitest";
import type { Finding, RuleContext } from "../../src/index.js";
import { documentationRequiredRule } from "../../src/rules/index.js";

describe("documentation-required", () => {
  it("validates requirements", () => {
    expect(() => documentationRequiredRule.validateOptions({})).toThrow(/requirements/);
    expect(() =>
      documentationRequiredRule.validateOptions({
        requirements: [{ when: ["src/**"], docs: [] }],
      }),
    ).toThrow(/docs/);
  });

  it("requires docs in the change set for matching sources", () => {
    const findings = documentationRequiredRule.evaluate({
      repositoryRoot: "/repo",
      changeSet: {
        files: [{ path: "src/api.ts", kind: "modified" }],
      },
      options: documentationRequiredRule.validateOptions({
        requirements: [{ when: ["src/**"], docs: ["docs/**"] }],
      }),
      severity: "error",
      analysis: { files: [] },
    } satisfies RuleContext) as Finding[];

    expect(findings).toHaveLength(1);
    expect(findings[0]?.message).toMatch(/documentation update/);
  });

  it("passes when a docs path is also changed", () => {
    const findings = documentationRequiredRule.evaluate({
      repositoryRoot: "/repo",
      changeSet: {
        files: [
          { path: "src/api.ts", kind: "modified" },
          { path: "docs/api.md", kind: "modified" },
        ],
      },
      options: documentationRequiredRule.validateOptions({
        requirements: [{ when: ["src/**"], docs: ["docs/**"] }],
      }),
      severity: "error",
      analysis: { files: [] },
    } satisfies RuleContext) as Finding[];

    expect(findings).toHaveLength(0);
  });
});
