import { describe, expect, it } from "vitest";
import type { Finding } from "../../src/core/types.js";
import { jsonReporter } from "../../src/reporters/json.js";

const sample: Finding[] = [
  {
    ruleId: "file-scope",
    severity: "error",
    filePath: "docs/a.md",
    message: "Path outside allow list",
  },
  {
    ruleId: "protected-paths",
    severity: "warning",
    filePath: "src/generated/x.ts",
    message: "Protected path modified",
    location: { line: 2 },
  },
];

describe("jsonReporter", () => {
  it("emits stable JSON with findings and summary", () => {
    const output = jsonReporter.format({
      findings: sample,
      meta: { preamble: ["should be ignored"] },
    });
    const parsed = JSON.parse(output) as {
      findings: Finding[];
      summary: { error: number; warning: number; info: number };
    };

    expect(parsed.findings).toHaveLength(2);
    expect(parsed.findings[0]?.ruleId).toBe("file-scope");
    expect(parsed.findings[0]?.suggestion).toMatch(/Review the change/);
    expect(parsed.findings[1]?.location).toEqual({ line: 2 });
    expect(parsed.summary).toEqual({ error: 1, warning: 1, info: 0 });
    expect(output).not.toContain("should be ignored");
    expect(Object.keys(parsed.summary)).toEqual(["error", "warning", "info"]);
  });

  it("emits empty findings with zero summary", () => {
    const parsed = JSON.parse(jsonReporter.format({ findings: [] })) as {
      findings: unknown[];
      summary: { error: number; warning: number; info: number };
    };
    expect(parsed.findings).toEqual([]);
    expect(parsed.summary).toEqual({ error: 0, warning: 0, info: 0 });
  });
});
