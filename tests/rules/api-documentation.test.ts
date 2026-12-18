import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import type { Finding, RuleContext } from "../../src/index.js";
import {
  apiDocumentationRule,
  docsMentionSymbol,
  extractExportedSymbolNames,
} from "../../src/rules/index.js";

async function tempRoot(): Promise<string> {
  return mkdtemp(path.join(os.tmpdir(), "axiomlet-api-docs-"));
}

describe("api-documentation helpers", () => {
  it("extracts exported symbols and skips type-only by default", () => {
    const names = extractExportedSymbolNames(
      [
        "export function runCli() {}",
        "export const EXIT_SUCCESS = 0;",
        "export type Severity = 'error';",
        "export interface Rule {}",
        "export { compareFindings };",
        "export default class Engine {}",
      ].join("\n"),
      "src/index.ts",
    );
    expect(names).toEqual(["compareFindings", "default", "EXIT_SUCCESS", "runCli"]);
  });

  it("matches whole-token symbol mentions in docs", () => {
    expect(docsMentionSymbol("See `runCli` for details.", "runCli")).toBe(true);
    expect(docsMentionSymbol("See runCliHelper.", "runCli")).toBe(false);
  });
});

describe("api-documentation", () => {
  it("validates surfaces", () => {
    expect(() => apiDocumentationRule.validateOptions({})).toThrow(/surfaces/);
  });

  it("requires docs in the change set when sources change", async () => {
    const root = await tempRoot();
    await mkdir(path.join(root, "src"), { recursive: true });
    await mkdir(path.join(root, "docs"), { recursive: true });
    await writeFile(path.join(root, "src", "index.ts"), "export function runCli() {}\n");
    await writeFile(path.join(root, "docs", "api.md"), "# API\n\nrunCli\n");

    const findings = (await apiDocumentationRule.evaluate({
      repositoryRoot: root,
      changeSet: { files: [{ path: "src/index.ts", kind: "modified" }] },
      options: apiDocumentationRule.validateOptions({
        surfaces: [{ sources: ["src/index.ts"], docs: ["docs/**/*.md"] }],
      }),
      severity: "error",
      analysis: { files: [] },
    } satisfies RuleContext)) as Finding[];

    expect(findings.some((f) => f.message.includes("require a documentation update"))).toBe(true);
  });

  it("flags exported symbols missing from docs", async () => {
    const root = await tempRoot();
    await mkdir(path.join(root, "src"), { recursive: true });
    await mkdir(path.join(root, "docs"), { recursive: true });
    await writeFile(
      path.join(root, "src", "index.ts"),
      "export function runCli() {}\nexport const EXIT_SUCCESS = 0;\n",
    );
    await writeFile(path.join(root, "docs", "api.md"), "# API\n\nrunCli\n");

    const findings = (await apiDocumentationRule.evaluate({
      repositoryRoot: root,
      changeSet: {
        files: [
          { path: "src/index.ts", kind: "modified" },
          { path: "docs/api.md", kind: "modified" },
        ],
      },
      options: apiDocumentationRule.validateOptions({
        surfaces: [
          {
            sources: ["src/index.ts"],
            docs: ["docs/**/*.md"],
            ignore: ["default"],
          },
        ],
      }),
      severity: "error",
      analysis: { files: [] },
    } satisfies RuleContext)) as Finding[];

    expect(findings).toHaveLength(1);
    expect(findings[0]?.message).toMatch(/EXIT_SUCCESS/);
  });

  it("passes when symbols are documented and docs join the change set", async () => {
    const root = await tempRoot();
    await mkdir(path.join(root, "src"), { recursive: true });
    await mkdir(path.join(root, "docs"), { recursive: true });
    await writeFile(
      path.join(root, "src", "index.ts"),
      "export function runCli() {}\nexport const EXIT_SUCCESS = 0;\n",
    );
    await writeFile(path.join(root, "docs", "api.md"), "# API\n\nrunCli\nEXIT_SUCCESS\n");

    const findings = (await apiDocumentationRule.evaluate({
      repositoryRoot: root,
      changeSet: {
        files: [
          { path: "src/index.ts", kind: "modified" },
          { path: "docs/api.md", kind: "modified" },
        ],
      },
      options: apiDocumentationRule.validateOptions({
        surfaces: [{ sources: ["src/index.ts"], docs: ["docs/api.md"] }],
      }),
      severity: "error",
      analysis: { files: [] },
    } satisfies RuleContext)) as Finding[];

    expect(findings).toEqual([]);
  });
});
