import { describe, expect, it } from "vitest";
import type { Finding } from "../../src/core/types.js";
import { DEFAULT_REMEDIATION } from "../../src/reporters/remediation.js";
import { formatLocationSuffix, terminalReporter } from "../../src/reporters/terminal.js";

const sample: Finding[] = [
  {
    ruleId: "no-forbidden-imports",
    severity: "error",
    filePath: "src/a.ts",
    message: 'Forbidden import "lodash"',
    location: { line: 1, column: 10 },
    suggestion: "Remove the import or allow it in config.",
  },
  {
    ruleId: "protected-paths",
    severity: "warning",
    filePath: "src/generated/x.ts",
    message: "Protected path modified",
  },
];

describe("formatLocationSuffix", () => {
  it("includes line and column when both are present", () => {
    expect(
      formatLocationSuffix({
        ruleId: "r",
        severity: "error",
        filePath: "a.ts",
        message: "m",
        location: { line: 3, column: 7 },
      }),
    ).toBe(":3:7");
  });

  it("includes line only when column is missing", () => {
    expect(
      formatLocationSuffix({
        ruleId: "r",
        severity: "error",
        filePath: "a.ts",
        message: "m",
        location: { line: 3 },
      }),
    ).toBe(":3");
  });

  it("omits the suffix when line is missing", () => {
    expect(
      formatLocationSuffix({
        ruleId: "r",
        severity: "error",
        filePath: "a.ts",
        message: "m",
      }),
    ).toBe("");
  });
});

describe("terminalReporter", () => {
  it("formats findings with locations, remediation, and summary", () => {
    const output = terminalReporter.format({ findings: sample });
    expect(output).toContain('error no-forbidden-imports src/a.ts:1:10 Forbidden import "lodash"');
    expect(output).toContain("remediation: Remove the import or allow it in config.");
    expect(output).toContain("warning protected-paths src/generated/x.ts Protected path modified");
    expect(output).toContain(`remediation: ${DEFAULT_REMEDIATION}`);
    expect(output).toContain("Summary: 2 finding(s) (error=1 warning=1 info=0)");
    expect(output.endsWith("\n")).toBe(true);
  });

  it("prints a clean empty message and optional preamble", () => {
    const output = terminalReporter.format({
      findings: [],
      meta: { preamble: ["Loaded config: .axiomlet.yml"] },
    });
    expect(output).toContain("Loaded config: .axiomlet.yml");
    expect(output).toContain("No policy violations found.");
  });
});
