import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { csharpAnalyzer } from "../../src/analyzers/index.js";

const fixturesRoot = path.join(path.dirname(fileURLToPath(import.meta.url)), "fixtures");

describe("CsharpAnalyzer", () => {
  it("supports .cs only", () => {
    expect(csharpAnalyzer.supports("Program.cs")).toBe(true);
    expect(csharpAnalyzer.supports("Program.java")).toBe(false);
  });

  it("extracts using and using-static directives", async () => {
    const result = await csharpAnalyzer.analyze({
      repositoryRoot: fixturesRoot,
      filePaths: ["csharp/src/App/Program.cs"],
    });

    const sample = result.files[0];
    expect(sample?.languageId).toBe("csharp");
    const specifiers = sample?.imports.map((entry) => entry.specifier) ?? [];
    expect(specifiers).toEqual([
      "System",
      "System.Collections.Generic",
      "System.Math",
      "App.Services.UserService",
    ]);

    const service = sample?.imports.find((entry) => entry.specifier === "App.Services.UserService");
    expect(service?.resolvedPath).toBe("App/Services/UserService.cs");

    const system = sample?.imports.find((entry) => entry.specifier === "System");
    expect(system?.resolvedPath).toBeUndefined();
  });
});
