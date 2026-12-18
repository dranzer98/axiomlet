import { describe, expect, it } from "vitest";
import {
  AnalyzerRegistry,
  CPP_EXTENSIONS,
  CSHARP_EXTENSIONS,
  defaultAnalyzerRegistry,
  detectLanguage,
  GO_EXTENSIONS,
  JAVA_EXTENSIONS,
  JAVASCRIPT_EXTENSIONS,
  PYTHON_EXTENSIONS,
  RUST_EXTENSIONS,
  TYPESCRIPT_EXTENSIONS,
  type AnalyzeRequest,
  type AnalysisResult,
  type LanguageAnalyzer,
} from "../../src/analyzers/index.js";

function fakeAnalyzer(id: string, extensions: string[]): LanguageAnalyzer {
  return {
    id,
    extensions,
    supports(filePath: string): boolean {
      return extensions.some((ext) => filePath.endsWith(ext));
    },
    async analyze(_request: AnalyzeRequest): Promise<AnalysisResult> {
      return { files: [] };
    },
  };
}

describe("AnalyzerRegistry", () => {
  it("registers, lists, and resolves analyzers by file extension", () => {
    const registry = new AnalyzerRegistry();
    registry.register(fakeAnalyzer("typescript", [".ts", ".tsx"]));
    registry.register(fakeAnalyzer("python", [".py"]));

    expect(registry.list().map((a) => a.id)).toEqual(["python", "typescript"]);
    expect(registry.forFile("src/app.ts")?.id).toBe("typescript");
    expect(registry.forFile("script.py")?.id).toBe("python");
    expect(registry.forFile("README.md")).toBeUndefined();
  });

  it("rejects duplicate analyzer ids", () => {
    const registry = new AnalyzerRegistry();
    registry.register(fakeAnalyzer("typescript", [".ts"]));
    expect(() => registry.register(fakeAnalyzer("typescript", [".tsx"]))).toThrow(
      /already registered/i,
    );
  });

  it("ships with all built-in language analyzers registered", () => {
    expect(defaultAnalyzerRegistry.list().map((a) => a.id)).toEqual([
      "cpp",
      "csharp",
      "go",
      "java",
      "javascript",
      "python",
      "rust",
      "typescript",
    ]);
    expect(defaultAnalyzerRegistry.forFile("src/app.ts")?.id).toBe("typescript");
    expect(defaultAnalyzerRegistry.forFile("src/widget.jsx")?.id).toBe("javascript");
    expect(defaultAnalyzerRegistry.forFile("svc/main.py")?.id).toBe("python");
    expect(defaultAnalyzerRegistry.forFile("cmd/app.go")?.id).toBe("go");
    expect(defaultAnalyzerRegistry.forFile("App.java")?.id).toBe("java");
    expect(defaultAnalyzerRegistry.forFile("Program.cs")?.id).toBe("csharp");
    expect(defaultAnalyzerRegistry.forFile("src/lib.rs")?.id).toBe("rust");
    expect(defaultAnalyzerRegistry.forFile("src/app.cpp")?.id).toBe("cpp");
  });

  it("exposes the union of registered extensions", () => {
    expect(defaultAnalyzerRegistry.allExtensions()).toEqual([
      ".c",
      ".cc",
      ".cpp",
      ".cs",
      ".cxx",
      ".go",
      ".h",
      ".hh",
      ".hpp",
      ".hxx",
      ".java",
      ".js",
      ".jsx",
      ".py",
      ".rs",
      ".ts",
      ".tsx",
    ]);
  });

  it("keeps detectLanguage in parity with registry routing", () => {
    const extensionSets = [
      TYPESCRIPT_EXTENSIONS,
      JAVASCRIPT_EXTENSIONS,
      PYTHON_EXTENSIONS,
      GO_EXTENSIONS,
      JAVA_EXTENSIONS,
      CSHARP_EXTENSIONS,
      RUST_EXTENSIONS,
      CPP_EXTENSIONS,
    ] as const;

    for (const extensions of extensionSets) {
      for (const ext of extensions) {
        const filePath = `src/sample${ext}`;
        const detected = detectLanguage(filePath);
        const routed = defaultAnalyzerRegistry.forFile(filePath);
        expect(detected, filePath).toBeDefined();
        expect(routed, filePath).toBeDefined();
        expect(routed?.id, filePath).toBe(detected);
      }
    }

    const allDetectable = new Set(extensionSets.flatMap((exts) => [...exts]));
    expect([...allDetectable].sort()).toEqual(defaultAnalyzerRegistry.allExtensions());
  });
});
