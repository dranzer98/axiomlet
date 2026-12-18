import { describe, expect, it } from "vitest";
import {
  detectLanguage,
  JAVASCRIPT_EXTENSIONS,
  TYPESCRIPT_EXTENSIONS,
  PYTHON_EXTENSIONS,
  GO_EXTENSIONS,
  JAVA_EXTENSIONS,
  CSHARP_EXTENSIONS,
  RUST_EXTENSIONS,
  CPP_EXTENSIONS,
} from "../../src/analyzers/index.js";

describe("detectLanguage", () => {
  it("maps supported language extensions", () => {
    expect(detectLanguage("src/app.ts")).toBe("typescript");
    expect(detectLanguage("src/App.tsx")).toBe("typescript");
    expect(detectLanguage("lib/util.js")).toBe("javascript");
    expect(detectLanguage("ui/Widget.jsx")).toBe("javascript");
    expect(detectLanguage("svc/main.py")).toBe("python");
    expect(detectLanguage("cmd/app.go")).toBe("go");
    expect(detectLanguage("App.java")).toBe("java");
    expect(detectLanguage("Program.cs")).toBe("csharp");
    expect(detectLanguage("src/lib.rs")).toBe("rust");
    expect(detectLanguage("src/app.cpp")).toBe("cpp");
    expect(detectLanguage("src/app.hpp")).toBe("cpp");
  });

  it("returns undefined for unsupported paths", () => {
    expect(detectLanguage("README.md")).toBeUndefined();
    expect(detectLanguage("src/app.mjs")).toBeUndefined();
    expect(detectLanguage("Makefile")).toBeUndefined();
  });

  it("exposes stable extension lists", () => {
    expect([...TYPESCRIPT_EXTENSIONS]).toEqual([".ts", ".tsx"]);
    expect([...JAVASCRIPT_EXTENSIONS]).toEqual([".js", ".jsx"]);
    expect([...PYTHON_EXTENSIONS]).toEqual([".py"]);
    expect([...GO_EXTENSIONS]).toEqual([".go"]);
    expect([...JAVA_EXTENSIONS]).toEqual([".java"]);
    expect([...CSHARP_EXTENSIONS]).toEqual([".cs"]);
    expect([...RUST_EXTENSIONS]).toEqual([".rs"]);
    expect([...CPP_EXTENSIONS]).toEqual([".c", ".cc", ".cpp", ".cxx", ".h", ".hh", ".hpp", ".hxx"]);
  });
});
