import { mkdtemp, mkdir, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import type { Finding, RuleContext } from "../../src/index.js";
import { packageBoundariesRule, type PackageBoundariesOptions } from "../../src/rules/index.js";

describe("package-boundaries", () => {
  it("validates packages and mayImport references", () => {
    expect(() => packageBoundariesRule.validateOptions({})).toThrow(/packages|discover/);
    expect(() =>
      packageBoundariesRule.validateOptions({
        packages: [{ name: "app", paths: ["packages/app/**"], mayImport: ["missing"] }],
      }),
    ).toThrow(/unknown package/);
  });

  it("accepts root shorthand and discover-only config", () => {
    const withRoot = packageBoundariesRule.validateOptions({
      packages: [{ name: "app", root: "packages/app", mayImport: ["app"] }],
    }) as PackageBoundariesOptions;
    expect(withRoot.packages[0]?.paths).toEqual(["packages/app", "packages/app/**"]);

    const discoverOnly = packageBoundariesRule.validateOptions({
      discover: [{ roots: ["packages/*"] }],
    }) as PackageBoundariesOptions;
    expect(discoverOnly.discover).toHaveLength(1);
    expect(discoverOnly.packages).toEqual([]);
  });

  it("flags disallowed cross-package imports with dependency paths", async () => {
    const findings = (await packageBoundariesRule.evaluate({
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
    } satisfies RuleContext)) as Finding[];

    expect(findings).toHaveLength(1);
    expect(findings[0]?.message).toMatch(/Package "app" must not import package "lib"/);
    expect(findings[0]?.message).toMatch(/via re-export/);
    expect(findings[0]?.dependencyPath).toEqual([
      "packages/app/src/main.ts",
      "packages/app/src/barrel.ts",
      "packages/lib/src/core.ts",
    ]);
  });

  it("discovers packages from packages/* and apps/* layouts", async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), "axiomlet-pb-"));
    await mkdir(path.join(root, "packages", "lib"), { recursive: true });
    await mkdir(path.join(root, "apps", "web"), { recursive: true });
    await writeFile(
      path.join(root, "packages", "lib", "package.json"),
      JSON.stringify({ name: "@acme/lib" }),
      "utf8",
    );
    await writeFile(
      path.join(root, "apps", "web", "package.json"),
      JSON.stringify({ name: "@acme/web" }),
      "utf8",
    );
    await writeFile(path.join(root, "apps", "web", "main.ts"), "export {};\n", "utf8");
    await writeFile(path.join(root, "packages", "lib", "index.ts"), "export {};\n", "utf8");

    const findings = (await packageBoundariesRule.evaluate({
      repositoryRoot: root,
      changeSet: { files: [{ path: "apps/web/main.ts", kind: "modified" }] },
      options: packageBoundariesRule.validateOptions({
        discover: [
          {
            roots: ["packages/*", "apps/*"],
            nameFrom: "packageJson",
            mayImportSelf: true,
          },
        ],
      }),
      severity: "error",
      analysis: {
        files: [
          {
            filePath: "apps/web/main.ts",
            languageId: "typescript",
            imports: [
              {
                specifier: "@acme/lib",
                resolvedPath: "packages/lib/index.ts",
                location: { line: 1, column: 1 },
              },
            ],
          },
        ],
      },
    } satisfies RuleContext)) as Finding[];

    expect(findings).toHaveLength(1);
    expect(findings[0]?.message).toMatch(
      /Package "@acme\/web" must not import package "@acme\/lib"/,
    );
  });

  it("flags transitive package reach when checkTransitive is enabled", async () => {
    const findings = (await packageBoundariesRule.evaluate({
      repositoryRoot: "/repo",
      changeSet: { files: [{ path: "packages/app/src/main.ts", kind: "modified" }] },
      options: packageBoundariesRule.validateOptions({
        checkTransitive: true,
        packages: [
          { name: "app", root: "packages/app", mayImport: ["app", "mid"] },
          { name: "mid", root: "packages/mid", mayImport: ["mid", "lib"] },
          { name: "lib", root: "packages/lib", mayImport: ["lib"] },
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
                specifier: "../mid/bridge.js",
                resolvedPath: "packages/mid/bridge.ts",
                location: { line: 1 },
              },
            ],
          },
          {
            filePath: "packages/mid/bridge.ts",
            languageId: "typescript",
            imports: [
              {
                specifier: "../lib/core.js",
                resolvedPath: "packages/lib/core.ts",
                location: { line: 1 },
              },
            ],
          },
          {
            filePath: "packages/lib/core.ts",
            languageId: "typescript",
            imports: [],
          },
        ],
      },
    } satisfies RuleContext)) as Finding[];

    expect(findings.some((finding) => finding.message.includes('"lib"'))).toBe(true);
    const libFinding = findings.find((finding) => finding.message.includes('"lib"'));
    expect(libFinding?.dependencyPath).toEqual([
      "packages/app/src/main.ts",
      "packages/mid/bridge.ts",
      "packages/lib/core.ts",
    ]);
    expect(libFinding?.message).toMatch(/transitive/);
  });
});
