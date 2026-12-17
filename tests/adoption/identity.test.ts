import { describe, expect, it } from "vitest";
import { findingIdentity } from "../../src/adoption/identity.js";
import type { Finding } from "../../src/core/types.js";

function finding(
  partial: Partial<Finding> & Pick<Finding, "ruleId" | "filePath" | "message">,
): Finding {
  return {
    severity: "error",
    ...partial,
  };
}

describe("findingIdentity", () => {
  it("is stable for the same finding fields", () => {
    const a = finding({
      ruleId: "no-forbidden-imports",
      filePath: "src/a.ts",
      message: 'Forbidden import "lodash"',
      location: { line: 1, column: 10 },
    });
    const b = finding({
      ruleId: "no-forbidden-imports",
      filePath: "src/a.ts",
      message: 'Forbidden import "lodash"',
      location: { line: 1, column: 10 },
    });
    expect(findingIdentity(a)).toBe(findingIdentity(b));
  });

  it("differs when rule, path, location, or message changes", () => {
    const base = finding({
      ruleId: "no-forbidden-imports",
      filePath: "src/a.ts",
      message: 'Forbidden import "lodash"',
      location: { line: 1, column: 10 },
    });
    expect(
      findingIdentity(
        finding({
          ...base,
          ruleId: "protected-paths",
        }),
      ),
    ).not.toBe(findingIdentity(base));
    expect(
      findingIdentity(
        finding({
          ...base,
          filePath: "src/b.ts",
        }),
      ),
    ).not.toBe(findingIdentity(base));
    expect(
      findingIdentity(
        finding({
          ...base,
          location: { line: 2, column: 10 },
        }),
      ),
    ).not.toBe(findingIdentity(base));
    expect(
      findingIdentity(
        finding({
          ...base,
          message: "other",
        }),
      ),
    ).not.toBe(findingIdentity(base));
  });

  it("uses 0 for missing line and column", () => {
    const without = finding({
      ruleId: "file-scope",
      filePath: "README.md",
      message: "outside allow",
    });
    expect(findingIdentity(without)).toContain("\u001f0\u001f0\u001f");
  });
});
