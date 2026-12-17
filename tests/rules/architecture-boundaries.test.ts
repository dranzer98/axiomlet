import { describe, expect, it } from "vitest";
import type { Finding, RuleContext } from "../../src/index.js";
import { architectureBoundariesRule } from "../../src/rules/index.js";

const layers = {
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
};

describe("architecture-boundaries", () => {
  it("validates layer options", () => {
    expect(() => architectureBoundariesRule.validateOptions({})).toThrow(/layers/);
    expect(() =>
      architectureBoundariesRule.validateOptions({
        layers: [{ name: "a", paths: ["a/**"], mayImport: ["missing"] }],
      }),
    ).toThrow(/unknown layer/);
  });

  it("flags disallowed cross-layer imports", () => {
    const options = architectureBoundariesRule.validateOptions(layers);
    const context: RuleContext = {
      repositoryRoot: "/repo",
      changeSet: { files: [{ path: "src/domain/entity.ts", kind: "modified" }] },
      options,
      severity: "error",
      analysis: {
        files: [
          {
            filePath: "src/domain/entity.ts",
            languageId: "typescript",
            imports: [
              {
                specifier: "../infrastructure/db.js",
                resolvedPath: "src/infrastructure/db.js",
                location: { line: 1, column: 20 },
              },
              {
                specifier: "./value.js",
                resolvedPath: "src/domain/value.js",
                location: { line: 2, column: 1 },
              },
            ],
          },
        ],
      },
    };

    const findings = architectureBoundariesRule.evaluate(context) as Finding[];
    expect(findings).toHaveLength(1);
    expect(findings[0]?.message).toMatch(/domain".*infrastructure/);
  });

  it("matches .js resolved paths against extension-filtered layer globs", () => {
    const options = architectureBoundariesRule.validateOptions({
      layers: [
        {
          name: "domain",
          paths: ["src/domain/**/*.ts"],
          mayImport: ["domain"],
        },
        {
          name: "infrastructure",
          paths: ["src/infrastructure/**/*.ts"],
          mayImport: ["domain", "infrastructure"],
        },
      ],
    });
    const context: RuleContext = {
      repositoryRoot: "/repo",
      changeSet: { files: [{ path: "src/domain/entity.ts", kind: "modified" }] },
      options,
      severity: "error",
      analysis: {
        files: [
          {
            filePath: "src/domain/entity.ts",
            languageId: "typescript",
            imports: [
              {
                specifier: "../infrastructure/db.js",
                resolvedPath: "src/infrastructure/db.js",
                location: { line: 1, column: 20 },
              },
            ],
          },
        ],
      },
    };

    const findings = architectureBoundariesRule.evaluate(context) as Finding[];
    expect(findings).toHaveLength(1);
    expect(findings[0]?.message).toMatch(/domain".*infrastructure/);
  });
});
