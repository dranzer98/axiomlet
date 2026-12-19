import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { goAnalyzer } from "../../src/analyzers/index.js";

const fixturesRoot = path.join(path.dirname(fileURLToPath(import.meta.url)), "fixtures");

describe("GoAnalyzer", () => {
  it("supports .go only", () => {
    expect(goAnalyzer.supports("main.go")).toBe(true);
    expect(goAnalyzer.supports("main.py")).toBe(false);
  });

  it("extracts single-line and block imports", async () => {
    const result = await goAnalyzer.analyze({
      repositoryRoot: fixturesRoot,
      filePaths: ["go/main.go"],
    });

    const sample = result.files[0];
    expect(sample?.languageId).toBe("go");
    const specifiers = sample?.imports.map((entry) => entry.specifier) ?? [];
    expect(specifiers).toEqual(["fmt", "os", "./local", "net/http"]);

    const relative = sample?.imports.find((entry) => entry.specifier === "./local");
    expect(relative?.resolvedPath).toBe("go/local/helper.go");

    const std = sample?.imports.find((entry) => entry.specifier === "fmt");
    expect(std?.resolvedPath).toBeUndefined();
  });
});
