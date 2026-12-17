import { describe, expect, it } from "vitest";
import { filterConfigSuppressions } from "../../src/adoption/suppressions.js";
import type { Finding } from "../../src/core/types.js";

const findings: Finding[] = [
  {
    ruleId: "no-forbidden-imports",
    severity: "error",
    filePath: "src/legacy/a.ts",
    message: 'Forbidden import "lodash"',
    location: { line: 1, column: 1 },
  },
  {
    ruleId: "no-forbidden-imports",
    severity: "error",
    filePath: "src/app.ts",
    message: 'Forbidden import "lodash"',
    location: { line: 2, column: 1 },
  },
  {
    ruleId: "protected-paths",
    severity: "warning",
    filePath: "src/generated/x.ts",
    message: "Protected path modified",
  },
];

describe("filterConfigSuppressions", () => {
  it("suppresses by rule and optional path globs", () => {
    const result = filterConfigSuppressions(findings, [
      {
        rule: "no-forbidden-imports",
        reason: "Legacy package still required",
        paths: ["src/legacy/**"],
      },
    ]);
    expect(result.suppressed).toHaveLength(1);
    expect(result.suppressed[0]?.filePath).toBe("src/legacy/a.ts");
    expect(result.active).toHaveLength(2);
  });

  it("suppresses all paths for a rule when paths are empty", () => {
    const result = filterConfigSuppressions(findings, [
      {
        rule: "no-forbidden-imports",
        reason: "Temporary org-wide exception",
        paths: [],
      },
    ]);
    expect(result.suppressed).toHaveLength(2);
    expect(result.active.map((f) => f.ruleId)).toEqual(["protected-paths"]);
  });

  it("stops suppressing after expires (inclusive end date)", () => {
    const suppressions = [
      {
        rule: "no-forbidden-imports",
        reason: "Temporary until cutover",
        paths: [],
        expires: "2026-06-01",
      },
    ];

    const stillActive = filterConfigSuppressions(findings, suppressions, {
      asOfDate: "2026-06-01",
    });
    expect(stillActive.suppressed).toHaveLength(2);

    const expired = filterConfigSuppressions(findings, suppressions, {
      asOfDate: "2026-06-02",
    });
    expect(expired.suppressed).toHaveLength(0);
    expect(expired.active).toHaveLength(3);
  });
});
