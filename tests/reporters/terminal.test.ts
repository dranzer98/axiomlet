import { describe, expect, it } from "vitest";
import type { Finding } from "../../src/core/types.js";
import { terminalReporter } from "../../src/reporters/terminal.js";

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

describe("terminalReporter", () => {
  it("formats findings with locations, suggestions, and summary", () => {
    const output = terminalReporter.format({ findings: sample });
    expect(output).toContain('error no-forbidden-imports src/a.ts:1:10 Forbidden import "lodash"');
    expect(output).toContain("suggestion: Remove the import or allow it in config.");
    expect(output).toContain("warning protected-paths src/generated/x.ts Protected path modified");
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
