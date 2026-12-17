import { describe, expect, it } from "vitest";
import type { AnalysisResult } from "../../src/analyzers/types.js";
import { findDependencyPaths, formatDependencyPath } from "../../src/core/dependency-paths.js";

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
        imports: [{ specifier: "./c.js", resolvedPath: "c.ts", location: { line: 1 } }],
      },
      {
        filePath: "c.ts",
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
});
