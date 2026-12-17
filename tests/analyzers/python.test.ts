import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { pythonAnalyzer } from "../../src/analyzers/index.js";
import { resolvePythonRelative } from "../../src/analyzers/python/index.js";

const fixturesRoot = path.join(path.dirname(fileURLToPath(import.meta.url)), "fixtures");

describe("PythonAnalyzer", () => {
  it("supports .py only", () => {
    expect(pythonAnalyzer.supports("a.py")).toBe(true);
    expect(pythonAnalyzer.supports("a.ts")).toBe(false);
  });

  it("extracts import and from-import statements", async () => {
    const result = await pythonAnalyzer.analyze({
      repositoryRoot: fixturesRoot,
      filePaths: ["python/app.py", "ignored.md"],
    });

    expect(result.files.map((f) => f.filePath)).toEqual(["python/app.py"]);
    const sample = result.files[0];
    expect(sample?.languageId).toBe("python");
    expect(sample?.diagnostics).toBeUndefined();

    const specifiers = sample?.imports.map((entry) => entry.specifier) ?? [];
    expect(specifiers).toEqual(["os", "pkg.util", "pkg.helper", ".local_mod", "..outside"]);

    const relative = sample?.imports.find((entry) => entry.specifier === ".local_mod");
    expect(relative?.resolvedPath).toBe("python/local_mod");

    const absPkg = sample?.imports.find((entry) => entry.specifier === "pkg.helper");
    expect(absPkg?.resolvedPath).toBeUndefined();

    const stdlib = sample?.imports.find((entry) => entry.specifier === "os");
    expect(stdlib?.resolvedPath).toBeUndefined();

    const relativeOutside = sample?.imports.find((entry) => entry.specifier === "..outside");
    expect(relativeOutside?.resolvedPath).toBe("outside");
  });

  it("resolves relative dots from the package directory", () => {
    expect(resolvePythonRelative("pkg/mod.py", ".", "sibling")).toBe("pkg/sibling");
    expect(resolvePythonRelative("pkg/mod.py", "..", "other")).toBe("other");
  });

  it("reports a diagnostic when the file cannot be read", async () => {
    const result = await pythonAnalyzer.analyze({
      repositoryRoot: fixturesRoot,
      filePaths: ["python/missing.py"],
    });
    expect(result.files).toHaveLength(1);
    expect(result.files[0]?.imports).toEqual([]);
    expect(result.files[0]?.diagnostics?.[0]?.severity).toBe("error");
  });
});
