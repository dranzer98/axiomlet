import { describe, expect, it } from "vitest";
import type { Finding } from "../../src/core/types.js";
import { DEFAULT_REMEDIATION } from "../../src/reporters/remediation.js";
import { sarifReporter } from "../../src/reporters/sarif.js";

const sample: Finding[] = [
  {
    ruleId: "no-forbidden-imports",
    severity: "error",
    filePath: "src/a.ts",
    message: 'Forbidden import "lodash"',
    location: { line: 1, column: 10, endLine: 1, endColumn: 18 },
    suggestion: "Remove the import or allow it in config.",
  },
  {
    ruleId: "protected-paths",
    severity: "warning",
    filePath: "src/generated/x.ts",
    message: "Protected path modified",
  },
  {
    ruleId: "ownership",
    severity: "info",
    filePath: "docs/readme.md",
    message: "No ownership entry covers this path",
    location: { line: 2 },
  },
];

describe("sarifReporter", () => {
  it("emits SARIF 2.1.0 with mapped severities, locations, and remediation", () => {
    const output = sarifReporter.format({
      findings: sample,
      meta: { preamble: ["ignored"], toolVersion: "0.4.3" },
    });
    const parsed = JSON.parse(output) as {
      $schema: string;
      version: string;
      runs: Array<{
        tool: {
          driver: {
            name: string;
            version?: string;
            informationUri: string;
            rules: Array<{ id: string; help?: { text: string } }>;
          };
        };
        results: Array<{
          ruleId: string;
          level: string;
          message: { text: string };
          locations: Array<{
            physicalLocation: {
              artifactLocation: { uri: string };
              region?: {
                startLine?: number;
                startColumn?: number;
                endLine?: number;
                endColumn?: number;
              };
            };
          }>;
          properties?: { remediation: string };
        }>;
      }>;
    };

    expect(parsed.version).toBe("2.1.0");
    expect(parsed.$schema).toContain("sarif-2.1.0");
    expect(parsed.runs).toHaveLength(1);

    const run = parsed.runs[0]!;
    expect(run.tool.driver.name).toBe("axiomlet");
    expect(run.tool.driver.version).toBe("0.4.3");
    expect(run.tool.driver.informationUri).toContain("github.com/dranzer98/axiomlet");
    expect(run.tool.driver.rules.map((rule) => rule.id)).toEqual([
      "no-forbidden-imports",
      "protected-paths",
      "ownership",
    ]);
    expect(output).not.toContain("ignored");

    expect(run.results).toHaveLength(3);

    const first = run.results[0]!;
    expect(first.ruleId).toBe("no-forbidden-imports");
    expect(first.level).toBe("error");
    expect(first.message.text).toContain("lodash");
    expect(first.locations[0]!.physicalLocation.artifactLocation.uri).toBe("src/a.ts");
    expect(first.locations[0]!.physicalLocation.region).toEqual({
      startLine: 1,
      startColumn: 10,
      endLine: 1,
      endColumn: 18,
    });
    expect(first.properties?.remediation).toBe("Remove the import or allow it in config.");

    const second = run.results[1]!;
    expect(second.level).toBe("warning");
    expect(second.locations[0]!.physicalLocation.region).toBeUndefined();
    expect(second.properties?.remediation).toBe(DEFAULT_REMEDIATION);

    const third = run.results[2]!;
    expect(third.level).toBe("note");
    expect(third.locations[0]!.physicalLocation.region).toEqual({ startLine: 2 });
  });

  it("emits a valid empty run with no findings", () => {
    const parsed = JSON.parse(sarifReporter.format({ findings: [] })) as {
      version: string;
      runs: Array<{ results: unknown[]; tool: { driver: { rules: unknown[] } } }>;
    };
    expect(parsed.version).toBe("2.1.0");
    expect(parsed.runs[0]!.results).toEqual([]);
    expect(parsed.runs[0]!.tool.driver.rules).toEqual([]);
  });
});
