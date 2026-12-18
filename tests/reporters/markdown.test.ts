import { describe, expect, it } from "vitest";
import type { Finding } from "../../src/core/types.js";
import { DEFAULT_REMEDIATION } from "../../src/reporters/remediation.js";
import { markdownReporter } from "../../src/reporters/markdown.js";

const sample: Finding[] = [
  {
    ruleId: "no-forbidden-imports",
    severity: "error",
    filePath: "src/a.ts",
    message: 'Forbidden import "lodash"',
    location: { line: 1, column: 10 },
    suggestion: "Remove the import or allow it in config.",
    dependencyPath: ["src/a.ts", "src/barrel.ts", "src/forbidden.ts"],
  },
  {
    ruleId: "protected-paths",
    severity: "warning",
    filePath: "src/generated/x.ts",
    message: "Protected path modified",
  },
];

describe("markdownReporter", () => {
  it("emits a job-summary friendly Markdown report", () => {
    const output = markdownReporter.format({
      findings: sample,
      meta: { preamble: ["Base: origin/main"] },
    });

    expect(output).toContain("# Axiomlet policy check");
    expect(output).toContain("> Base: origin/main");
    expect(output).toContain("**Summary:** 2 finding(s) (error=1 warning=1 info=0)");
    expect(output).toContain("## Findings");
    expect(output).toContain("### error `no-forbidden-imports` in `src/a.ts:1:10`");
    expect(output).toContain("Forbidden import");
    expect(output).toContain("- Remediation: Remove the import or allow it in config.");
    expect(output).toContain("- Path: `src/a.ts -> src/barrel.ts -> src/forbidden.ts`");
    expect(output).toContain("### warning `protected-paths` in `src/generated/x.ts`");
    expect(output).toContain(`- Remediation: ${DEFAULT_REMEDIATION}`);
  });

  it("reports a clean run and optional diagnostics", () => {
    const output = markdownReporter.format({
      findings: [],
      diagnostics: [
        {
          filePath: "src/broken.ts",
          severity: "error",
          message: "Failed to read file",
          location: { line: 4 },
        },
      ],
    });
    expect(output).toContain("No policy violations found.");
    expect(output).toContain("## Analyzer diagnostics");
    expect(output).toContain("**error** `src/broken.ts:4`: Failed to read file");
  });
});
