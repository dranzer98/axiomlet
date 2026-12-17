import { describe, expect, it } from "vitest";
import type { Finding, RuleContext } from "../../src/index.js";
import { fileScopeRule } from "../../src/rules/index.js";

describe("file-scope", () => {
  it("validates that allow or deny is present", () => {
    expect(() => fileScopeRule.validateOptions({})).toThrow(/allow|deny/);
    expect(() => fileScopeRule.validateOptions({ allow: [] })).toThrow(/allow|deny/);
  });

  it("flags paths outside allow and paths matching deny", () => {
    const options = fileScopeRule.validateOptions({
      allow: ["src/**", "tests/**"],
      deny: ["src/generated/**"],
    });
    const context: RuleContext = {
      repositoryRoot: "/repo",
      changeSet: {
        files: [
          { path: "src/app.ts", kind: "modified" },
          { path: "docs/readme.md", kind: "modified" },
          { path: "src/generated/x.ts", kind: "added" },
          {
            path: "src/moved.ts",
            kind: "renamed",
            previousPath: "docs/old.md",
          },
        ],
      },
      options,
      severity: "error",
      analysis: { files: [] },
    };

    const findings = fileScopeRule.evaluate(context) as Finding[];
    expect(findings.map((f) => `${f.filePath}:${f.message}`).sort()).toEqual([
      'docs/readme.md:Path "docs/readme.md" is outside the allowed file-scope.',
      'src/generated/x.ts:Path "src/generated/x.ts" is denied by file-scope policy.',
      'src/moved.ts:Path "docs/old.md" is outside the allowed file-scope.',
    ]);
    expect(findings.every((f) => f.ruleId === "file-scope")).toBe(true);
  });
});
