import { describe, expect, it } from "vitest";
import {
  detectLanguage,
  JAVASCRIPT_EXTENSIONS,
  TYPESCRIPT_EXTENSIONS,
} from "../../src/analyzers/index.js";

describe("detectLanguage", () => {
  it("maps MVP TypeScript and JavaScript extensions", () => {
    expect(detectLanguage("src/app.ts")).toBe("typescript");
    expect(detectLanguage("src/App.tsx")).toBe("typescript");
    expect(detectLanguage("lib/util.js")).toBe("javascript");
    expect(detectLanguage("ui/Widget.jsx")).toBe("javascript");
  });

  it("returns undefined for unsupported paths", () => {
    expect(detectLanguage("README.md")).toBeUndefined();
    expect(detectLanguage("src/app.mjs")).toBeUndefined();
    expect(detectLanguage("Makefile")).toBeUndefined();
  });

  it("exposes stable MVP extension lists", () => {
    expect([...TYPESCRIPT_EXTENSIONS]).toEqual([".ts", ".tsx"]);
    expect([...JAVASCRIPT_EXTENSIONS]).toEqual([".js", ".jsx"]);
  });
});
