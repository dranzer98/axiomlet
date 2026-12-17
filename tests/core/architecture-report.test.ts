import { describe, expect, it } from "vitest";
import {
  buildArchitectureReport,
  collectAnalyzerDiagnostics,
  formatArchitectureReportHuman,
} from "../../src/core/architecture-report.js";
import type { AnalysisResult } from "../../src/analyzers/types.js";

describe("architecture-report", () => {
  const analysis: AnalysisResult = {
    files: [
      {
        filePath: "src/a.ts",
        languageId: "typescript",
        imports: [
          {
            specifier: "./b.js",
            resolvedPath: "src/b.ts",
            location: { line: 1 },
            viaReExport: true,
            viaPath: ["src/barrel.ts"],
          },
        ],
        diagnostics: [{ message: "Failed to parse", severity: "error" }],
      },
      {
        filePath: "src/b.ts",
        languageId: "typescript",
        imports: [],
      },
    ],
  };

  it("collects diagnostics in stable order", () => {
    expect(collectAnalyzerDiagnostics(analysis)).toEqual([
      {
        filePath: "src/a.ts",
        severity: "error",
        message: "Failed to parse",
      },
    ]);
  });

  it("builds a deterministic report with edges and cycles", () => {
    const report = buildArchitectureReport({
      analysis,
      changeSet: { files: [{ path: "src/a.ts", kind: "modified" }] },
      groups: [{ kind: "layer", name: "src", paths: ["src/**"] }],
      matchGroup: (paths, filePath) => filePath.startsWith("src/"),
    });

    expect(report.analyzedFiles).toBe(2);
    expect(report.edges).toHaveLength(1);
    expect(report.edges[0]?.viaPath).toEqual(["src/barrel.ts"]);
    expect(report.diagnostics).toHaveLength(1);
    expect(report.groups[0]?.files).toEqual(["src/a.ts", "src/b.ts"]);
    expect(formatArchitectureReportHuman(report)).toMatch(/Architecture report/);
  });
});
