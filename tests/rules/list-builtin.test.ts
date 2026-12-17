import { describe, expect, it } from "vitest";
import { listBuiltinRules } from "../../src/rules/index.js";

describe("listBuiltinRules", () => {
  it("returns builtin rules in sorted id order", () => {
    const rules = listBuiltinRules();
    expect(rules.map((rule) => rule.id)).toEqual([
      "architecture-boundaries",
      "dependency-allowlist",
      "file-scope",
      "naming-conventions",
      "no-circular-dependencies",
      "no-forbidden-imports",
      "ownership",
      "protected-paths",
      "required-files",
      "required-tests",
    ]);
  });
});
