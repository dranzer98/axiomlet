import { describe, expect, it } from "vitest";
import { mergeConfigLayers, mergeConfigs, type ConfigLayer } from "../../src/config/merge.js";
import type { AxiomletConfig } from "../../src/config/types.js";

function baseConfig(overrides: Partial<AxiomletConfig> = {}): AxiomletConfig {
  return {
    version: 1,
    rules: {
      "no-forbidden-imports": {
        severity: "error",
        options: { forbidden: ["lodash"] },
      },
    },
    include: [],
    exclude: ["**/*.md"],
    languages: {},
    suppressions: [],
    baseline: "",
    plugins: [],
    packs: [],
    conditionals: [],
    profiles: {},
    ...overrides,
  };
}

describe("mergeConfigs", () => {
  it("replaces rules, concatenates exclude/suppressions, and respects disables", () => {
    const merged = mergeConfigs(
      baseConfig({
        suppressions: [
          {
            rule: "no-forbidden-imports",
            reason: "Root exception",
            paths: ["src/root/**"],
          },
        ],
        baseline: ".axiomlet-baseline.json",
      }),
      {
        version: 1,
        rules: {
          "naming-conventions": {
            severity: "error",
            options: { rules: [] },
          },
        },
        include: ["packages/app/**"],
        exclude: ["packages/app/**/*.gen.ts"],
        languages: { typescript: { tsconfig: "packages/app/tsconfig.json" } },
        suppressions: [
          {
            rule: "naming-conventions",
            reason: "App bridge names",
            paths: [],
          },
        ],
        baseline: "packages/app/.axiomlet-baseline.json",
        plugins: ["./plugins/app.mjs"],
        packs: [],
        conditionals: [],
        profiles: {},
      },
      ["no-forbidden-imports"],
    );

    expect(merged.rules["no-forbidden-imports"]).toBeUndefined();
    expect(merged.rules["naming-conventions"]?.severity).toBe("error");
    expect(merged.include).toEqual(["packages/app/**"]);
    expect(merged.exclude).toEqual(["**/*.md", "packages/app/**/*.gen.ts"]);
    expect(merged.suppressions).toHaveLength(2);
    expect(merged.baseline).toBe("packages/app/.axiomlet-baseline.json");
    expect(merged.plugins).toEqual(["./plugins/app.mjs"]);
    expect(merged.languages).toEqual({
      typescript: { tsconfig: "packages/app/tsconfig.json" },
    });
  });

  it("concatenates and de-duplicates plugins and packs", () => {
    const merged = mergeConfigs(
      baseConfig({
        plugins: ["./plugins/shared.mjs", "./plugins/a.mjs"],
        packs: ["./packs/shared", "./packs/a"],
      }),
      baseConfig({
        rules: {},
        plugins: ["./plugins/a.mjs", "./plugins/b.mjs"],
        packs: ["./packs/a", "./packs/b"],
      }),
    );
    expect(merged.plugins).toEqual(["./plugins/shared.mjs", "./plugins/a.mjs", "./plugins/b.mjs"]);
    expect(merged.packs).toEqual(["./packs/shared", "./packs/a", "./packs/b"]);
  });
});

describe("mergeConfigLayers", () => {
  it("merges root-first chains", () => {
    const layers: ConfigLayer[] = [
      {
        configPath: "/repo/.axiomlet.yml",
        directory: "/repo",
        relativeDirectory: "",
        config: baseConfig(),
        disabledRules: [],
      },
      {
        configPath: "/repo/packages/app/.axiomlet.yml",
        directory: "/repo/packages/app",
        relativeDirectory: "packages/app",
        config: baseConfig({
          rules: {
            "protected-paths": {
              severity: "warning",
              options: { paths: ["packages/app/generated/**"] },
            },
          },
        }),
        disabledRules: [],
      },
    ];

    const effective = mergeConfigLayers(layers);
    expect(effective.rules["no-forbidden-imports"]).toBeDefined();
    expect(effective.rules["protected-paths"]?.severity).toBe("warning");
  });
});
