import { describe, expect, it } from "vitest";
import type { Finding, RuleContext } from "../../src/index.js";
import { ownershipRule } from "../../src/rules/index.js";

function context(options: unknown, files: RuleContext["changeSet"]["files"]): RuleContext {
  return {
    repositoryRoot: "/repo",
    changeSet: { files },
    options: ownershipRule.validateOptions(options),
    severity: "error",
    analysis: { files: [] },
  };
}

describe("ownership", () => {
  it("validates options", () => {
    expect(() => ownershipRule.validateOptions({})).toThrow(/entries/);
    expect(() =>
      ownershipRule.validateOptions({
        entries: [{ paths: ["src/**"], owners: [] }],
      }),
    ).toThrow(/non-empty/);
  });

  it("flags uncovered changed paths when requireCoverage is true", () => {
    const findings = ownershipRule.evaluate(
      context(
        {
          entries: [{ paths: ["src/billing/**"], owners: ["@billing"] }],
          include: ["src/**"],
        },
        [
          { path: "src/billing/invoice.ts", kind: "modified" },
          { path: "src/other/util.ts", kind: "modified" },
        ],
      ),
    ) as Finding[];

    expect(findings).toHaveLength(1);
    expect(findings[0]?.filePath).toBe("src/other/util.ts");
  });

  it("emits no findings when requireCoverage is false", () => {
    const findings = ownershipRule.evaluate(
      context(
        {
          entries: [{ paths: ["src/billing/**"], owners: ["@billing"] }],
          requireCoverage: false,
        },
        [{ path: "src/other/util.ts", kind: "modified" }],
      ),
    ) as Finding[];
    expect(findings).toHaveLength(0);
  });
});
