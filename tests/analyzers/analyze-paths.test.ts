import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { analyzePaths, createDefaultAnalyzerRegistry } from "../../src/analyzers/index.js";

const fixturesRoot = path.join(path.dirname(fileURLToPath(import.meta.url)), "fixtures");

describe("analyzePaths", () => {
  it("routes files to TypeScript and JavaScript analyzers", async () => {
    const registry = createDefaultAnalyzerRegistry();
    const result = await analyzePaths(registry, {
      repositoryRoot: fixturesRoot,
      filePaths: [
        "typescript/sample.ts",
        "javascript/sample.js",
        "README.md",
        "typescript/component.tsx",
      ],
    });

    expect(result.files.map((f) => f.filePath)).toEqual([
      "javascript/sample.js",
      "typescript/component.tsx",
      "typescript/sample.ts",
    ]);
    expect(result.files.map((f) => f.languageId)).toEqual([
      "javascript",
      "typescript",
      "typescript",
    ]);
  });
});
