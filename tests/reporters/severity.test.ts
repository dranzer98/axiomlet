import { describe, expect, it } from "vitest";
import type { Finding } from "../../src/core/types.js";
import { filterFindingsByMinSeverity } from "../../src/reporters/severity.js";

function finding(severity: Finding["severity"], ruleId: string): Finding {
  return {
    ruleId,
    severity,
    filePath: "src/a.ts",
    message: `${severity} finding`,
  };
}

describe("filterFindingsByMinSeverity", () => {
  const findings = [
    finding("info", "r-info"),
    finding("warning", "r-warn"),
    finding("error", "r-error"),
  ];

  it("keeps all findings for min severity info", () => {
    expect(filterFindingsByMinSeverity(findings, "info")).toEqual(findings);
  });

  it("drops info when min severity is warning", () => {
    expect(filterFindingsByMinSeverity(findings, "warning").map((f) => f.severity)).toEqual([
      "warning",
      "error",
    ]);
  });

  it("keeps only errors when min severity is error", () => {
    expect(filterFindingsByMinSeverity(findings, "error").map((f) => f.severity)).toEqual([
      "error",
    ]);
  });

  it("preserves input order", () => {
    const shuffled = [finding("error", "a"), finding("info", "b"), finding("warning", "c")];
    expect(filterFindingsByMinSeverity(shuffled, "warning").map((f) => f.ruleId)).toEqual([
      "a",
      "c",
    ]);
  });
});
