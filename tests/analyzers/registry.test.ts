import { describe, expect, it } from "vitest";
import {
  AnalyzerRegistry,
  defaultAnalyzerRegistry,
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

  it("ships with TypeScript and JavaScript analyzers registered", () => {
    expect(defaultAnalyzerRegistry.list().map((a) => a.id)).toEqual(["javascript", "typescript"]);
    expect(defaultAnalyzerRegistry.forFile("src/app.ts")?.id).toBe("typescript");
    expect(defaultAnalyzerRegistry.forFile("src/widget.jsx")?.id).toBe("javascript");
  });
});
