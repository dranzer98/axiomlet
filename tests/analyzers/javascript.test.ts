import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { javascriptAnalyzer } from "../../src/analyzers/index.js";

const fixturesRoot = path.join(path.dirname(fileURLToPath(import.meta.url)), "fixtures");

describe("JavaScriptAnalyzer", () => {
  it("supports .js and .jsx only", () => {
    expect(javascriptAnalyzer.supports("a.js")).toBe(true);
    expect(javascriptAnalyzer.supports("a.jsx")).toBe(true);
    expect(javascriptAnalyzer.supports("a.ts")).toBe(false);
    expect(javascriptAnalyzer.supports("a.tsx")).toBe(false);
  });

  it("extracts ESM imports, re-exports, require, and dynamic import", async () => {
    const result = await javascriptAnalyzer.analyze({
      repositoryRoot: fixturesRoot,
      filePaths: ["javascript/sample.js", "javascript/component.jsx"],
    });

    expect(result.files.map((f) => f.filePath)).toEqual([
      "javascript/component.jsx",
      "javascript/sample.js",
    ]);

    const sample = result.files.find((f) => f.filePath === "javascript/sample.js");
    expect(sample?.languageId).toBe("javascript");
    expect(sample?.imports.map((entry) => entry.specifier)).toEqual([
      "./helper.js",
      "lodash",
      "node:fs",
      "./local.js",
      "./dynamic.js",
      "./reexport.js",
    ]);

    expect(sample?.imports.find((entry) => entry.specifier === "./helper.js")?.resolvedPath).toBe(
      "javascript/helper.js",
    );
    expect(
      sample?.imports.find((entry) => entry.specifier === "lodash")?.resolvedPath,
    ).toBeUndefined();

    expect(sample?.imports.find((entry) => entry.specifier === "./dynamic.js")?.isDynamic).toBe(
      true,
    );
    expect(sample?.imports.find((entry) => entry.specifier === "./reexport.js")?.isReExport).toBe(
      true,
    );
    expect(sample?.imports.find((entry) => entry.specifier === "./local.js")?.isDynamic).toBe(true);

    const component = result.files.find((f) => f.filePath === "javascript/component.jsx");
    expect(component?.imports.map((entry) => entry.specifier)).toEqual(["react", "./card.js"]);
  });
});
