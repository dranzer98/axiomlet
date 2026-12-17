import { describe, expect, it } from "vitest";
import { listBuiltinRules } from "../../src/rules/index.js";

describe("listBuiltinRules", () => {
  it("returns the five Milestone 4 rules in sorted id order", () => {
    const rules = listBuiltinRules();
    expect(rules.map((rule) => rule.id)).toEqual([
      "architecture-boundaries",
      "file-scope",
      "no-forbidden-imports",
      "protected-paths",
      "required-tests",
    ]);
  });
});
