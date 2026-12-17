import { describe, expect, it } from "vitest";
import type { AnalysisResult } from "../../src/analyzers/types.js";
import {
  explainDependencyPath,
  findDependencyPaths,
  formatDependencyPath,
  formatDependencyPathNote,
} from "../../src/core/dependency-paths.js";

describe("dependency-paths", () => {
  const analysis: AnalysisResult = {
    files: [
      {
        filePath: "a.ts",
        languageId: "typescript",
        imports: [{ specifier: "./b.js", resolvedPath: "b.ts", location: { line: 1 } }],
      },
      {
        filePath: "b.ts",
        languageId: "typescript",
        imports: [
          { specifier: "./c.js", resolvedPath: "c.ts", location: { line: 1 } },
          { specifier: "./d.js", resolvedPath: "d.ts", location: { line: 2 } },
        ],
      },
      {
        filePath: "c.ts",
        languageId: "typescript",
        imports: [{ specifier: "./d.js", resolvedPath: "d.ts", location: { line: 1 } }],
      },
      {
        filePath: "d.ts",
        languageId: "typescript",
        imports: [],
      },
    ],
  };

  it("formats hop lists", () => {
    expect(formatDependencyPath(["a.ts", "b.ts", "c.ts"])).toBe("a.ts -> b.ts -> c.ts");
  });

  it("finds a transitive path", () => {
    expect(findDependencyPaths(analysis, "a.ts", "c.ts")).toEqual([["a.ts", "b.ts", "c.ts"]]);
  });

  it("returns empty when unreachable", () => {
    expect(findDependencyPaths(analysis, "c.ts", "a.ts")).toEqual([]);
  });

  it("explains a re-export path and reports BFS alternates", () => {
    const explanation = explainDependencyPath(
      analysis,
      "a.ts",
      {
        resolvedPath: "d.ts",
        viaReExport: true,
        viaPath: ["b.ts"],
      },
      { maxPaths: 5 },
    );
    expect(explanation?.kind).toBe("re-export");
    expect(explanation?.path).toEqual(["a.ts", "b.ts", "d.ts"]);
    expect(explanation?.alternates.length).toBeGreaterThan(0);
    expect(formatDependencyPathNote(explanation)).toMatch(/via re-export \(2 hops; \d+ alternate/);
  });

  it("explains a transitive BFS path", () => {
    const explanation = explainDependencyPath(analysis, "a.ts", {
      resolvedPath: "c.ts",
    });
    expect(explanation).toEqual({
      path: ["a.ts", "b.ts", "c.ts"],
      kind: "transitive",
      alternates: [],
    });
    expect(formatDependencyPathNote(explanation)).toBe(" via transitive import (2 hops)");
  });

  it("explains a direct edge", () => {
    const explanation = explainDependencyPath(analysis, "a.ts", {
      resolvedPath: "b.ts",
    });
    expect(explanation?.kind).toBe("direct");
    expect(formatDependencyPathNote(explanation, "./b.js")).toBe(' (via "./b.js")');
  });
});
