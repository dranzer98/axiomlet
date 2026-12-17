import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { typescriptAnalyzer } from "../../src/analyzers/index.js";

const fixturesRoot = path.join(path.dirname(fileURLToPath(import.meta.url)), "fixtures");

describe("TypeScriptAnalyzer", () => {
  it("supports .ts and .tsx only", () => {
    expect(typescriptAnalyzer.supports("a.ts")).toBe(true);
    expect(typescriptAnalyzer.supports("a.tsx")).toBe(true);
    expect(typescriptAnalyzer.supports("a.js")).toBe(false);
    expect(typescriptAnalyzer.supports("a.jsx")).toBe(false);
  });

  it("extracts imports and locations from TypeScript fixtures", async () => {
    const result = await typescriptAnalyzer.analyze({
      repositoryRoot: fixturesRoot,
      filePaths: ["typescript/sample.ts", "typescript/component.tsx", "ignored.md"],
    });

    expect(result.files.map((f) => f.filePath)).toEqual([
      "typescript/component.tsx",
      "typescript/sample.ts",
    ]);

    const sample = result.files.find((f) => f.filePath === "typescript/sample.ts");
    expect(sample?.languageId).toBe("typescript");
    expect(sample?.diagnostics).toBeUndefined();

    const specifiers = sample?.imports.map((entry) => entry.specifier) ?? [];
    expect(specifiers).toEqual([
      "./types.js",
      "../domain/user.js",
      "node:fs",
      "./helper.js",
      "./types.js",
      "./lazy.js",
    ]);

    const typeOnly = sample?.imports.filter((entry) => entry.isTypeOnly === true) ?? [];
    expect(typeOnly.map((entry) => entry.specifier)).toEqual(["./types.js", "./types.js"]);

    const relative = sample?.imports.find((entry) => entry.specifier === "../domain/user.js");
    expect(relative?.resolvedPath).toBe("domain/user.js");
    expect(relative?.location.line).toBeTypeOf("number");
    expect(relative?.location.column).toBeTypeOf("number");

    const packageImport = sample?.imports.find((entry) => entry.specifier === "node:fs");
    expect(packageImport?.resolvedPath).toBeUndefined();

    const reexport = sample?.imports.find((entry) => entry.specifier === "./helper.js");
    expect(reexport?.isReExport).toBe(true);

    const dynamic = sample?.imports.find((entry) => entry.specifier === "./lazy.js");
    expect(dynamic?.isDynamic).toBe(true);

    const component = result.files.find((f) => f.filePath === "typescript/component.tsx");
    expect(component?.imports.map((entry) => entry.specifier)).toEqual(["react", "./button.js"]);
  });

  it("reports a diagnostic when the file cannot be read", async () => {
    const result = await typescriptAnalyzer.analyze({
      repositoryRoot: fixturesRoot,
      filePaths: ["typescript/missing.ts"],
    });
    expect(result.files).toHaveLength(1);
    expect(result.files[0]?.imports).toEqual([]);
    expect(result.files[0]?.diagnostics?.[0]?.severity).toBe("error");
    expect(result.files[0]?.diagnostics?.[0]?.message).toMatch(/Failed to read file/);
  });
});
