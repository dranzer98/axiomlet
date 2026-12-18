import { describe, expect, it } from "vitest";
import {
  applyMatchingConditionals,
  applySelectedProfiles,
  conditionalWhenMatches,
  ConfigError,
  normalizeConfig,
  validateRawConfig,
} from "../../src/config/index.js";
import type { ChangeSet } from "../../src/core/types.js";

function changeSet(paths: string[]): ChangeSet {
  return {
    files: paths.map((path) => ({ path, kind: "modified" as const })),
  };
}

describe("conditionals and profiles", () => {
  it("validates and normalizes conditionals and profiles", () => {
    const raw = validateRawConfig({
      version: 1,
      rules: {},
      conditionals: [
        {
          when: { paths: ["schemas/**"] },
          rules: {
            "generated-files": {
              severity: "error",
              options: { groups: [{ inputs: ["schemas/**"], outputs: ["out/**"] }] },
            },
          },
        },
      ],
      profiles: {
        strict: {
          rules: {
            "env-consistency": {
              options: { declared: [".env.example"] },
            },
          },
        },
      },
    });
    const config = normalizeConfig(raw);
    expect(config.conditionals).toHaveLength(1);
    expect(config.profiles["strict"]?.rules["env-consistency"]).toBeDefined();
  });

  it("matches path and env predicates", () => {
    expect(
      conditionalWhenMatches({ paths: ["schemas/**"] }, changeSet(["schemas/a.json"]), {}),
    ).toBe(true);
    expect(conditionalWhenMatches({ paths: ["schemas/**"] }, changeSet(["src/a.ts"]), {})).toBe(
      false,
    );
    expect(
      conditionalWhenMatches({ env: { CI: "true" } }, changeSet(["src/a.ts"]), { CI: "true" }),
    ).toBe(true);
    expect(
      conditionalWhenMatches({ env: { CI: "true" } }, changeSet(["src/a.ts"]), { CI: "false" }),
    ).toBe(false);
  });

  it("applies matching conditional rules", () => {
    const config = normalizeConfig(
      validateRawConfig({
        version: 1,
        rules: {},
        conditionals: [
          {
            when: { paths: ["schemas/**"] },
            rules: {
              "protected-paths": {
                severity: "warning",
                options: { paths: ["src/generated/**"] },
              },
            },
          },
        ],
      }),
    );
    const applied = applyMatchingConditionals(config, changeSet(["schemas/user.json"]), {});
    expect(applied.rules["protected-paths"]?.severity).toBe("warning");
  });

  it("applies selected profiles and rejects unknown names", () => {
    const config = normalizeConfig(
      validateRawConfig({
        version: 1,
        rules: {},
        profiles: {
          strict: {
            rules: {
              "file-scope": {
                severity: "error",
                options: { allow: ["src/**"] },
              },
            },
          },
        },
      }),
    );
    const applied = applySelectedProfiles(config, ["strict"]);
    expect(applied.rules["file-scope"]?.severity).toBe("error");
    expect(() => applySelectedProfiles(config, ["missing"])).toThrow(ConfigError);
  });
});
