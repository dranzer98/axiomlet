import { describe, expect, it } from "vitest";
import { listBuiltinRules } from "../../src/rules/index.js";

describe("listBuiltinRules", () => {
  it("returns builtin rules in sorted id order", () => {
    const rules = listBuiltinRules();
    expect(rules.map((rule) => rule.id)).toEqual([
      "api-documentation",
      "architecture-boundaries",
      "changelog-required",
      "commit-message",
      "config-consistency",
      "dependency-allowlist",
      "documentation-required",
      "env-consistency",
      "file-scope",
      "generated-files",
      "naming-conventions",
      "no-circular-dependencies",
      "no-forbidden-imports",
      "ownership",
      "package-boundaries",
      "protected-paths",
      "required-files",
      "required-migrations",
      "required-tests",
    ]);
  });
});
