import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  CppAnalyzer,
  cppAnalyzer,
  includeDirsFromCompileCommand,
} from "../../src/analyzers/cpp/index.js";

const fixturesRoot = path.join(path.dirname(fileURLToPath(import.meta.url)), "fixtures");
const cppRoot = path.join(fixturesRoot, "cpp");

describe("includeDirsFromCompileCommand", () => {
  it("parses -I and -isystem forms", () => {
    expect(
      includeDirsFromCompileCommand("c++ -Iinclude -isystem /usr/include -I nested -c a.cpp"),
    ).toEqual(["include", "/usr/include", "nested"]);
  });
});

describe("CppAnalyzer", () => {
  it("supports C/C++ extensions", () => {
    expect(cppAnalyzer.supports("src/app.cpp")).toBe(true);
    expect(cppAnalyzer.supports("src/app.hpp")).toBe(true);
    expect(cppAnalyzer.supports("src/app.rs")).toBe(false);
  });

  it("extracts includes, resolves quoted paths, skips #if 0", async () => {
    const result = await cppAnalyzer.analyze({
      repositoryRoot: cppRoot,
      filePaths: ["src/app.cpp"],
    });

    const sample = result.files[0];
    expect(sample?.languageId).toBe("cpp");
    expect(sample?.diagnostics).toBeUndefined();

    const bySpec = new Map(sample?.imports.map((entry) => [entry.specifier, entry]));
    expect(bySpec.get("local.h")?.resolvedPath).toBe("src/local.h");
    expect(bySpec.get("nested/util.hpp")?.resolvedPath).toBe("src/nested/util.hpp");
    expect(bySpec.get("vector")?.resolvedPath).toBeUndefined();
    expect(bySpec.get("stdio.h")?.resolvedPath).toBeUndefined();
    expect(bySpec.get("experimental/optional")?.resolvedPath).toBeUndefined();
    expect(bySpec.has("disabled.h")).toBe(false);
  });

  it("resolves angle includes via compile_commands include paths", async () => {
    const analyzer = new CppAnalyzer({
      compileCommandsPath: "compile_commands.json",
    });
    const result = await analyzer.analyze({
      repositoryRoot: cppRoot,
      filePaths: ["src/with_angle.cpp"],
    });

    const sample = result.files[0];
    const bySpec = new Map(sample?.imports.map((entry) => [entry.specifier, entry]));
    expect(bySpec.get("project/api.h")?.resolvedPath).toBe("include/project/api.h");
    expect(bySpec.get("local.h")?.resolvedPath).toBe("src/local.h");
  });

  it("resolves angle includes via configured includePaths", async () => {
    const analyzer = new CppAnalyzer({ includePaths: ["include"] });
    const result = await analyzer.analyze({
      repositoryRoot: cppRoot,
      filePaths: ["src/with_angle.cpp"],
    });
    const api = result.files[0]?.imports.find((entry) => entry.specifier === "project/api.h");
    expect(api?.resolvedPath).toBe("include/project/api.h");
  });
});
