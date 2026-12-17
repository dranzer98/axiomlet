import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { javaAnalyzer } from "../../src/analyzers/index.js";

const fixturesRoot = path.join(path.dirname(fileURLToPath(import.meta.url)), "fixtures");

describe("JavaAnalyzer", () => {
  it("supports .java only", () => {
    expect(javaAnalyzer.supports("App.java")).toBe(true);
    expect(javaAnalyzer.supports("App.cs")).toBe(false);
  });

  it("extracts import and import-static declarations", async () => {
    const result = await javaAnalyzer.analyze({
      repositoryRoot: fixturesRoot,
      filePaths: ["java/src/main/java/com/example/App.java"],
    });

    const sample = result.files[0];
    expect(sample?.languageId).toBe("java");
    const specifiers = sample?.imports.map((entry) => entry.specifier) ?? [];
    expect(specifiers).toEqual([
      "java.util.List",
      "com.example.util.Helper",
      "com.example.util.Constants",
      "com.example.util.*",
    ]);

    const helper = sample?.imports.find((entry) => entry.specifier === "com.example.util.Helper");
    expect(helper?.resolvedPath).toBe("src/main/java/com/example/util/Helper.java");

    const wildcard = sample?.imports.find((entry) => entry.specifier === "com.example.util.*");
    expect(wildcard?.resolvedPath).toBeUndefined();
  });
});
