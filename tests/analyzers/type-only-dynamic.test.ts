import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { typescriptAnalyzer } from "../../src/analyzers/index.js";
import {
  architectureBoundariesRule,
  noForbiddenImportsRule,
} from "../../src/rules/index.js";
import type { Finding, RuleContext } from "../../src/index.js";

const fixturesDir = path.dirname(fileURLToPath(import.meta.url));
const typeOnlyRoot = path.join(fixturesDir, "fixtures", "typeonly");
const dynamicRoot = path.join(fixturesDir, "fixtures", "dynamic");

describe("type-only import detection", () => {
  it("marks import type, export type, and all-inline type bindings", async () => {
    const result = await typescriptAnalyzer.analyze({
      repositoryRoot: typeOnlyRoot,
      filePaths: ["mixed.ts"],
    });
    const imports = result.files[0]?.imports ?? [];

    const importTypeA = imports.find(
      (entry) => entry.specifier === "./a.js" && entry.isReExport !== true,
    );
    const mixedB = imports.find((entry) => entry.specifier === "./b.js");
    const allInlineC = imports.find((entry) => entry.specifier === "./c.js");
    const reexportType = imports.find(
      (entry) => entry.specifier === "./a.js" && entry.isReExport === true,
    );

    expect(importTypeA?.isTypeOnly).toBe(true);
    expect(mixedB?.isTypeOnly).toBeUndefined();
    expect(allInlineC?.isTypeOnly).toBe(true);
    expect(reexportType?.isTypeOnly).toBe(true);
  });

  it("ignores type-only imports by default for architecture and forbidden rules", () => {
    const analysis = {
      files: [
        {
          filePath: "src/domain/entity.ts",
          languageId: "typescript",
          imports: [
            {
              specifier: "../infrastructure/db.js",
              resolvedPath: "src/infrastructure/db.ts",
              location: { line: 1, column: 1 },
              isTypeOnly: true,
            },
            {
              specifier: "lodash",
              location: { line: 2, column: 1 },
              isTypeOnly: true,
            },
          ],
        },
      ],
    };

    const arch = architectureBoundariesRule.evaluate({
      repositoryRoot: "/repo",
      changeSet: { files: [{ path: "src/domain/entity.ts", kind: "modified" }] },
      options: architectureBoundariesRule.validateOptions({
        layers: [
          { name: "domain", paths: ["src/domain/**"], mayImport: ["domain"] },
          {
            name: "infrastructure",
            paths: ["src/infrastructure/**"],
            mayImport: ["domain", "infrastructure"],
          },
        ],
      }),
      severity: "error",
      analysis,
    } as RuleContext) as Finding[];
    expect(arch).toHaveLength(0);

    const forbidden = noForbiddenImportsRule.evaluate({
      repositoryRoot: "/repo",
      changeSet: { files: [{ path: "src/domain/entity.ts", kind: "modified" }] },
      options: noForbiddenImportsRule.validateOptions({ forbidden: ["lodash"] }),
      severity: "error",
      analysis,
    } as RuleContext) as Finding[];
    expect(forbidden).toHaveLength(0);
  });

  it("can enforce type-only edges when ignoreTypeOnly is false", () => {
    const analysis = {
      files: [
        {
          filePath: "src/domain/entity.ts",
          languageId: "typescript",
          imports: [
            {
              specifier: "lodash",
              location: { line: 1, column: 1 },
              isTypeOnly: true,
            },
          ],
        },
      ],
    };

    const findings = noForbiddenImportsRule.evaluate({
      repositoryRoot: "/repo",
      changeSet: { files: [{ path: "src/domain/entity.ts", kind: "modified" }] },
      options: noForbiddenImportsRule.validateOptions({
        forbidden: ["lodash"],
        ignoreTypeOnly: false,
      }),
      severity: "error",
      analysis,
    } as RuleContext) as Finding[];

    expect(findings).toHaveLength(1);
  });
});

describe("dynamic import extraction", () => {
  it("tags literal import() and require() and skips non-literals", async () => {
    const result = await typescriptAnalyzer.analyze({
      repositoryRoot: dynamicRoot,
      filePaths: ["loader.ts"],
    });
    const imports = result.files[0]?.imports ?? [];
    const specifiers = imports.map((entry) => entry.specifier).sort();
    expect(specifiers).toEqual(["./mod-a.js", "./mod-b.js", "./mod-c.js"]);
    expect(imports.every((entry) => entry.isDynamic === true)).toBe(true);
    expect(imports.some((entry) => entry.specifier.includes("mod-d"))).toBe(false);
  });
});
