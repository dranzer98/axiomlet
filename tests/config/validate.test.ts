import { describe, expect, it } from "vitest";
import { ConfigError } from "../../src/config/errors.js";
import { normalizeConfig } from "../../src/config/normalize.js";
import { validateRawConfig } from "../../src/config/validate.js";

describe("validateRawConfig", () => {
  it("accepts a minimal valid config", () => {
    const raw = validateRawConfig({ version: 1, rules: {} });
    expect(raw["version"]).toBe(1);
  });

  it("accepts a representative config shape", () => {
    const raw = validateRawConfig({
      version: 1,
      rules: {
        "no-forbidden-imports": {
          severity: "error",
          options: { forbidden: ["@app/infrastructure/*"] },
        },
        "protected-paths": {
          severity: "warning",
          options: { paths: ["src/generated/**"] },
        },
      },
      include: ["src/**"],
      exclude: ["**/*.generated.ts"],
      languages: { typescript: { tsconfig: "tsconfig.json" } },
    });
    const config = normalizeConfig(raw);
    expect(config.version).toBe(1);
    expect(config.rules["no-forbidden-imports"]?.severity).toBe("error");
    expect(config.include).toEqual(["src/**"]);
    expect(config.exclude).toEqual(["**/*.generated.ts"]);
  });

  it("rejects missing version and rules", () => {
    expect(() => validateRawConfig({})).toThrow(ConfigError);
    expect(() => validateRawConfig({ version: 1 })).toThrow(/rules/i);
    expect(() => validateRawConfig({ rules: {} })).toThrow(/version/i);
  });

  it("rejects unsupported version and unknown keys", () => {
    expect(() => validateRawConfig({ version: 2, rules: {} })).toThrow(
      /Unsupported config version/,
    );
    expect(() => validateRawConfig({ version: 1, rules: {}, extra: true })).toThrow(
      /Unknown top-level key/,
    );
  });

  it("rejects invalid severity and non-object rules", () => {
    expect(() =>
      validateRawConfig({
        version: 1,
        rules: { x: { severity: "fatal" } },
      }),
    ).toThrow(/invalid severity/);
    expect(() => validateRawConfig({ version: 1, rules: { x: "error" } })).toThrow(
      /must be a mapping/,
    );
  });

  it("normalizes omitted options and include/exclude", () => {
    const config = normalizeConfig(
      validateRawConfig({
        version: 1,
        rules: { "file-scope": { severity: "info" } },
      }),
    );
    expect(config.rules["file-scope"]?.options).toEqual({});
    expect(config.include).toEqual([]);
    expect(config.exclude).toEqual([]);
    expect(config.languages).toEqual({});
    expect(config.suppressions).toEqual([]);
    expect(config.baseline).toBe("");
    expect(config.plugins).toEqual([]);
    expect(config.packs).toEqual([]);
  });

  it("accepts suppressions with required reasons and baseline path", () => {
    const config = normalizeConfig(
      validateRawConfig({
        version: 1,
        rules: {},
        baseline: ".axiomlet-baseline.json",
        suppressions: [
          {
            rule: "no-forbidden-imports",
            reason: "Legacy vendor SDK until migration completes",
            paths: ["src/legacy/**"],
            expires: "2026-12-31",
          },
        ],
      }),
    );
    expect(config.baseline).toBe(".axiomlet-baseline.json");
    expect(config.suppressions).toEqual([
      {
        rule: "no-forbidden-imports",
        reason: "Legacy vendor SDK until migration completes",
        paths: ["src/legacy/**"],
        expires: "2026-12-31",
      },
    ]);
  });

  it("rejects suppressions without a reason", () => {
    expect(() =>
      validateRawConfig({
        version: 1,
        rules: {},
        suppressions: [{ rule: "protected-paths" }],
      }),
    ).toThrow(/reason/);
  });

  it("rejects invalid suppression expires values", () => {
    expect(() =>
      validateRawConfig({
        version: 1,
        rules: {},
        suppressions: [
          {
            rule: "protected-paths",
            reason: "temporary",
            expires: "06-01-2026",
          },
        ],
      }),
    ).toThrow(/YYYY-MM-DD/);

    expect(() =>
      validateRawConfig({
        version: 1,
        rules: {},
        suppressions: [
          {
            rule: "protected-paths",
            reason: "temporary",
            expires: "2026-13-40",
          },
        ],
      }),
    ).toThrow(/valid calendar date/);
  });

  it("accepts plugins and rejects empty plugin entries", () => {
    const config = normalizeConfig(
      validateRawConfig({
        version: 1,
        rules: {},
        plugins: ["./plugins/team.mjs", "  ./plugins/extra.mjs  "],
      }),
    );
    expect(config.plugins).toEqual(["./plugins/team.mjs", "./plugins/extra.mjs"]);

    expect(() =>
      validateRawConfig({
        version: 1,
        rules: {},
        plugins: ["  "],
      }),
    ).toThrow(/plugins\[0\]/);
  });

  it("accepts packs and rejects empty pack entries", () => {
    const config = normalizeConfig(
      validateRawConfig({
        version: 1,
        rules: {},
        packs: ["./packs/baseline", "  ./packs/extra  "],
      }),
    );
    expect(config.packs).toEqual(["./packs/baseline", "./packs/extra"]);

    expect(() =>
      validateRawConfig({
        version: 1,
        rules: {},
        packs: ["  "],
      }),
    ).toThrow(/packs\[0\]/);
  });

  it("accepts false to disable an inherited rule id", () => {
    const config = normalizeConfig(
      validateRawConfig({
        version: 1,
        rules: {
          "protected-paths": false,
          "no-forbidden-imports": {
            severity: "error",
            options: { forbidden: ["lodash"] },
          },
        },
      }),
    );
    expect(config.rules["protected-paths"]).toBeUndefined();
    expect(config.rules["no-forbidden-imports"]).toBeDefined();
  });
});
