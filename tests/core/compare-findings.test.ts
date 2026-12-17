import { describe, expect, it } from "vitest";
import { compareFindings, type Finding } from "../../src/core/index.js";

function finding(
  partial: Partial<Finding> & Pick<Finding, "filePath" | "ruleId" | "message">,
): Finding {
  return {
    severity: "error",
    ...partial,
  };
}

describe("compareFindings", () => {
  it("orders by path, then line, then column, then rule id, then message", () => {
    const findings: Finding[] = [
      finding({
        filePath: "b.ts",
        ruleId: "r1",
        message: "m",
        location: { line: 1, column: 1 },
      }),
      finding({
        filePath: "a.ts",
        ruleId: "r2",
        message: "m",
        location: { line: 2, column: 1 },
      }),
      finding({
        filePath: "a.ts",
        ruleId: "r1",
        message: "z",
        location: { line: 1, column: 2 },
      }),
      finding({
        filePath: "a.ts",
        ruleId: "r1",
        message: "a",
        location: { line: 1, column: 1 },
      }),
    ];

    const sorted = [...findings].sort(compareFindings);
    expect(
      sorted.map(
        (f) => `${f.filePath}:${f.location?.line}:${f.location?.column}:${f.ruleId}:${f.message}`,
      ),
    ).toEqual(["a.ts:1:1:r1:a", "a.ts:1:2:r1:z", "a.ts:2:1:r2:m", "b.ts:1:1:r1:m"]);
  });
});
