import { describe, expect, it } from "vitest";
import type { Finding, RuleContext } from "../../src/index.js";
import { namingConventionsRule } from "../../src/rules/index.js";

function context(options: unknown, files: RuleContext["changeSet"]["files"]): RuleContext {
  return {
    repositoryRoot: "/repo",
    changeSet: { files },
    options: namingConventionsRule.validateOptions(options),
    severity: "error",
    analysis: { files: [] },
  };
}

describe("naming-conventions", () => {
  it("validates style and regex exclusivity", () => {
    expect(() => namingConventionsRule.validateOptions({ rules: [] })).toThrow(/non-empty/);
    expect(() =>
      namingConventionsRule.validateOptions({
        rules: [{ paths: ["src/**"], style: "kebab-case", regex: ".*" }],
      }),
    ).toThrow(/exactly one/);
    expect(() =>
      namingConventionsRule.validateOptions({
        rules: [{ paths: ["src/**"], style: "nope" }],
      }),
    ).toThrow(/kebab-case/);
  });

  it("enforces PascalCase basenames", () => {
    const findings = namingConventionsRule.evaluate(
      context(
        {
          rules: [{ paths: ["src/components/**/*.tsx"], style: "PascalCase" }],
        },
        [
          { path: "src/components/UserCard.tsx", kind: "added" },
          { path: "src/components/user-card.tsx", kind: "added" },
        ],
      ),
    ) as Finding[];

    expect(findings).toHaveLength(1);
    expect(findings[0]?.filePath).toBe("src/components/user-card.tsx");
  });

  it("enforces custom basename regexes", () => {
    const findings = namingConventionsRule.evaluate(
      context(
        {
          rules: [{ paths: ["scripts/**/*.py"], regex: "^[a-z][a-z0-9_]*\\.py$" }],
        },
        [
          { path: "scripts/clean_data.py", kind: "modified" },
          { path: "scripts/Clean-Data.py", kind: "modified" },
        ],
      ),
    ) as Finding[];

    expect(findings).toHaveLength(1);
    expect(findings[0]?.filePath).toBe("scripts/Clean-Data.py");
  });
});
