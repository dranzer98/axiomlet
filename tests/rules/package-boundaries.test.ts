import { describe, expect, it } from "vitest";
import type { Finding, RuleContext } from "../../src/index.js";
import { packageBoundariesRule } from "../../src/rules/index.js";

describe("package-boundaries", () => {
  it("validates packages and mayImport references", () => {
    expect(() => packageBoundariesRule.validateOptions({})).toThrow(/packages/);
    expect(() =>
      packageBoundariesRule.validateOptions({
        packages: [{ name: "app", paths: ["packages/app/**"], mayImport: ["missing"] }],
      }),
    ).toThrow(/unknown package/);
  });

  it("flags disallowed cross-package imports with dependency paths", () => {
    const findings = packageBoundariesRule.evaluate({
      repositoryRoot: "/repo",
      changeSet: { files: [{ path: "packages/app/src/main.ts", kind: "modified" }] },
      options: packageBoundariesRule.validateOptions({
        packages: [
          {
            name: "app",
            paths: ["packages/app/**"],
            mayImport: ["app"],
          },
          {
            name: "lib",
            paths: ["packages/lib/**"],
            mayImport: ["lib"],
          },
        ],
      }),
      severity: "error",
      analysis: {
        files: [
          {
            filePath: "packages/app/src/main.ts",
            languageId: "typescript",
            imports: [
              {
                specifier: "@lib/core",
                resolvedPath: "packages/lib/src/core.ts",
                location: { line: 1, column: 1 },
                viaReExport: true,
                viaPath: ["packages/app/src/barrel.ts"],
              },
            ],
          },
        ],
      },
    } satisfies RuleContext) as Finding[];

    expect(findings).toHaveLength(1);
    expect(findings[0]?.message).toMatch(/Package "app" must not import package "lib"/);
    expect(findings[0]?.dependencyPath).toEqual([
      "packages/app/src/main.ts",
      "packages/app/src/barrel.ts",
      "packages/lib/src/core.ts",
    ]);
  });
});
