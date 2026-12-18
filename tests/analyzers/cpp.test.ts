import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  CppAnalyzer,
  cppAnalyzer,
  cppAnalyzerFromLanguages,
  includeDirsFromCompileCommand,
  resolveCompileCommandsPath,
} from "../../src/analyzers/cpp/index.js";
import { createWorkingTreeContentProvider } from "../../src/git/content.js";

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
    const analyzer = new CppAnalyzer({ autoDiscoverCompileCommands: false });
    const result = await analyzer.analyze({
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

  it("auto-discovers repo-root compile_commands.json", async () => {
    const analyzer = new CppAnalyzer();
    const result = await analyzer.analyze({
      repositoryRoot: cppRoot,
      filePaths: ["src/with_angle.cpp"],
    });
    const api = result.files[0]?.imports.find((entry) => entry.specifier === "project/api.h");
    expect(api?.resolvedPath).toBe("include/project/api.h");
  });

  it("resolves angle includes via configured includePaths", async () => {
    const analyzer = new CppAnalyzer({
      includePaths: ["include"],
      autoDiscoverCompileCommands: false,
    });
    const result = await analyzer.analyze({
      repositoryRoot: cppRoot,
      filePaths: ["src/with_angle.cpp"],
    });
    const api = result.files[0]?.imports.find((entry) => entry.specifier === "project/api.h");
    expect(api?.resolvedPath).toBe("include/project/api.h");
  });

  it("wires languages.cpp via cppAnalyzerFromLanguages", async () => {
    const analyzer = cppAnalyzerFromLanguages({
      cpp: {
        compileCommands: "compile_commands.json",
        includePaths: ["include"],
      },
    });
    const result = await analyzer.analyze({
      repositoryRoot: cppRoot,
      filePaths: ["src/with_angle.cpp"],
    });
    const api = result.files[0]?.imports.find((entry) => entry.specifier === "project/api.h");
    expect(api?.resolvedPath).toBe("include/project/api.h");
  });

  it("warns when an explicit compile_commands path is missing", async () => {
    const analyzer = new CppAnalyzer({
      compileCommandsPath: "missing/compile_commands.json",
    });
    const result = await analyzer.analyze({
      repositoryRoot: cppRoot,
      filePaths: ["src/app.cpp"],
    });
    expect(result.files[0]?.diagnostics?.[0]?.severity).toBe("warning");
    expect(result.files[0]?.diagnostics?.[0]?.message).toMatch(/compileCommands not found/i);
  });

  it("resolveCompileCommandsPath prefers explicit then default", async () => {
    const content = createWorkingTreeContentProvider(cppRoot);
    const discovered = await resolveCompileCommandsPath({ content });
    expect(discovered.path).toBe("compile_commands.json");
    expect(discovered.explicit).toBe(false);

    const missing = await resolveCompileCommandsPath({
      explicitPath: "nope.json",
      content,
    });
    expect(missing.path).toBeUndefined();
    expect(missing.diagnostics[0]?.severity).toBe("warning");
  });

  it("does not bind compile_commands flags by basename alone", async () => {
    const { mkdir, mkdtemp, writeFile } = await import("node:fs/promises");
    const os = await import("node:os");
    const root = await mkdtemp(path.join(os.tmpdir(), "axiomlet-cpp-basename-"));
    await mkdir(path.join(root, "src", "a"), { recursive: true });
    await mkdir(path.join(root, "other"), { recursive: true });
    await mkdir(path.join(root, "include_b"), { recursive: true });
    await writeFile(path.join(root, "src", "a", "app.cpp"), "#include <hdr.h>\n", "utf8");
    await writeFile(path.join(root, "other", "app.cpp"), "int x = 1;\n", "utf8");
    await writeFile(path.join(root, "include_b", "hdr.h"), "#pragma once\n", "utf8");
    await writeFile(
      path.join(root, "compile_commands.json"),
      JSON.stringify([
        {
          directory: root,
          file: "other/app.cpp",
          command: "c++ -Iinclude_b -c other/app.cpp",
        },
      ]),
      "utf8",
    );

    const analyzer = new CppAnalyzer({ compileCommandsPath: "compile_commands.json" });
    const result = await analyzer.analyze({
      repositoryRoot: root,
      filePaths: ["src/a/app.cpp"],
    });
    const hdr = result.files[0]?.imports.find((entry) => entry.specifier === "hdr.h");
    expect(hdr?.resolvedPath).toBeUndefined();
  });
});
