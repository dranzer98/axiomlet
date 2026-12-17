import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { analyzeWithImportClosure, enrichIndirectReExports } from "../../src/core/index.js";
import { architectureBoundariesRule, noForbiddenImportsRule } from "../../src/rules/index.js";
import type { Finding, RuleContext } from "../../src/index.js";

const fixturesRoot = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  "fixtures",
  "reexports",
);

describe("re-export enrichment", () => {
  it("marks barrel export-from as isReExport and enriches importers", async () => {
    const analysis = await analyzeWithImportClosure({
      repositoryRoot: fixturesRoot,
      seedPaths: ["src/application/service.ts"],
    });

    const barrel = analysis.files.find((file) => file.filePath === "src/domain/index.ts");
    expect(barrel?.imports.some((entry) => entry.isReExport === true)).toBe(true);

    const service = analysis.files.find((file) => file.filePath === "src/application/service.ts");
    const indirect = service?.imports.filter((entry) => entry.viaReExport === true) ?? [];
    expect(indirect).toHaveLength(1);
    expect(indirect[0]?.resolvedPath).toBe("src/infrastructure/db.ts");
    expect(indirect[0]?.specifier).toBe("../domain/index.js");
    expect(indirect[0]?.viaPath).toEqual(["src/domain/index.ts"]);
  });

  it("flags architecture violations through barrel re-exports", async () => {
    const analysis = await analyzeWithImportClosure({
      repositoryRoot: fixturesRoot,
      seedPaths: ["src/application/service.ts"],
    });

    const options = architectureBoundariesRule.validateOptions({
      layers: [
        {
          name: "domain",
          paths: ["src/domain/**"],
          mayImport: ["domain"],
        },
        {
          name: "application",
          paths: ["src/application/**"],
          mayImport: ["domain", "application"],
        },
        {
          name: "infrastructure",
          paths: ["src/infrastructure/**"],
          mayImport: ["domain", "application", "infrastructure"],
        },
      ],
    });

    const context: RuleContext = {
      repositoryRoot: fixturesRoot,
      changeSet: { files: [{ path: "src/application/service.ts", kind: "modified" }] },
      options,
      severity: "error",
      analysis,
    };

    const findings = architectureBoundariesRule.evaluate(context) as Finding[];
    expect(findings.some((finding) => /re-export/i.test(finding.message))).toBe(true);
    expect(findings.some((finding) => /infrastructure/i.test(finding.message))).toBe(true);
  });

  it("does not attribute non-reexport barrel imports to consumers", () => {
    const analysis = enrichIndirectReExports(
      {
        files: [
          {
            filePath: "src/application/service.ts",
            languageId: "typescript",
            imports: [
              {
                specifier: "../domain/index.js",
                resolvedPath: "src/domain/index.ts",
                location: { line: 1, column: 1 },
              },
            ],
          },
          {
            filePath: "src/domain/index.ts",
            languageId: "typescript",
            imports: [
              {
                specifier: "../infrastructure/secret.js",
                resolvedPath: "src/infrastructure/secret.ts",
                location: { line: 1, column: 1 },
                // regular import, not a re-export
              },
            ],
          },
        ],
      },
      ["src/application/service.ts"],
    );

    const service = analysis.files.find((file) => file.filePath === "src/application/service.ts");
    expect(service?.imports.some((entry) => entry.viaReExport === true)).toBe(false);
  });

  it("flags forbidden paths reached only through re-exports", async () => {
    const analysis = await analyzeWithImportClosure({
      repositoryRoot: fixturesRoot,
      seedPaths: ["src/application/service.ts"],
    });

    const findings = noForbiddenImportsRule.evaluate({
      repositoryRoot: fixturesRoot,
      changeSet: { files: [{ path: "src/application/service.ts", kind: "modified" }] },
      options: noForbiddenImportsRule.validateOptions({
        forbidden: ["src/infrastructure/**"],
      }),
      severity: "error",
      analysis,
    }) as Finding[];

    expect(findings).toHaveLength(1);
    expect(findings[0]?.message).toMatch(/re-export/);
  });
});
