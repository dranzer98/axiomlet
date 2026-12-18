import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import type { Finding, RuleContext } from "../../src/index.js";
import {
  requiredFilesRule,
  requiredTestsRule,
  type RequiredTestsOptions,
} from "../../src/rules/index.js";

async function tempRoot(): Promise<string> {
  return mkdtemp(path.join(os.tmpdir(), "axiomlet-companion-modes-"));
}

describe("companion-file modes", () => {
  it("required-files mode=changed requires patch inclusion, not mere existence", async () => {
    const root = await tempRoot();
    await mkdir(path.join(root, "src"), { recursive: true });
    await mkdir(path.join(root, "docs"), { recursive: true });
    await writeFile(path.join(root, "src", "api.ts"), "export {};\n");
    await writeFile(path.join(root, "docs", "api.md"), "# api\n");

    const options = requiredFilesRule.validateOptions({
      requirements: [
        {
          name: "public-api-documentation",
          when: "src/**/*.ts",
          require: ["docs/api.md"],
          mode: "changed",
        },
      ],
    });

    const missingInPatch = (await requiredFilesRule.evaluate({
      repositoryRoot: root,
      changeSet: { files: [{ path: "src/api.ts", kind: "modified" }] },
      options,
      severity: "error",
      analysis: { files: [] },
    } satisfies RuleContext)) as Finding[];
    expect(missingInPatch).toHaveLength(1);
    expect(missingInPatch[0]?.message).toMatch(/same change set/);

    const included = (await requiredFilesRule.evaluate({
      repositoryRoot: root,
      changeSet: {
        files: [
          { path: "src/api.ts", kind: "modified" },
          { path: "docs/api.md", kind: "modified" },
        ],
      },
      options,
      severity: "error",
      analysis: { files: [] },
    } satisfies RuleContext)) as Finding[];
    expect(included).toHaveLength(0);
  });

  it("required-files mode=exists-and-changed requires both", async () => {
    const root = await tempRoot();
    await mkdir(path.join(root, "src"), { recursive: true });
    await writeFile(path.join(root, "src", "schema.ts"), "export {};\n");

    const options = requiredFilesRule.validateOptions({
      requirements: [
        {
          when: "src/**/*.ts",
          require: ["migrations/001.sql"],
          mode: "exists-and-changed",
        },
      ],
    });

    const missingFile = (await requiredFilesRule.evaluate({
      repositoryRoot: root,
      changeSet: {
        files: [
          { path: "src/schema.ts", kind: "modified" },
          { path: "migrations/001.sql", kind: "added" },
        ],
      },
      options,
      severity: "error",
      analysis: { files: [] },
    } satisfies RuleContext)) as Finding[];
    expect(missingFile).toHaveLength(1);
    expect(missingFile[0]?.message).toMatch(/requires file/);

    await mkdir(path.join(root, "migrations"), { recursive: true });
    await writeFile(path.join(root, "migrations", "001.sql"), "SELECT 1;\n");

    const ok = (await requiredFilesRule.evaluate({
      repositoryRoot: root,
      changeSet: {
        files: [
          { path: "src/schema.ts", kind: "modified" },
          { path: "migrations/001.sql", kind: "added" },
        ],
      },
      options,
      severity: "error",
      analysis: { files: [] },
    } satisfies RuleContext)) as Finding[];
    expect(ok).toHaveLength(0);
  });

  it("required-tests default mode remains exists; exists-and-changed is opt-in", async () => {
    const root = await tempRoot();
    await mkdir(path.join(root, "src"), { recursive: true });
    await mkdir(path.join(root, "tests"), { recursive: true });
    await writeFile(path.join(root, "src", "a.ts"), "export {};\n");
    await writeFile(path.join(root, "tests", "a.test.ts"), "export {};\n");

    const existsOnly = requiredTestsRule.validateOptions({
      mappings: [{ source: "src/**/*.ts", test: "tests/**/*.test.ts" }],
    }) as RequiredTestsOptions;
    expect(existsOnly.mappings[0]?.mode).toBe("exists");

    const okExists = (await requiredTestsRule.evaluate({
      repositoryRoot: root,
      changeSet: { files: [{ path: "src/a.ts", kind: "modified" }] },
      options: existsOnly,
      severity: "error",
      analysis: { files: [] },
    } satisfies RuleContext)) as Finding[];
    expect(okExists).toHaveLength(0);

    const needsChange = requiredTestsRule.validateOptions({
      mappings: [
        {
          source: "src/**/*.ts",
          test: "tests/**/*.test.ts",
          mode: "exists-and-changed",
        },
      ],
    });
    const findings = (await requiredTestsRule.evaluate({
      repositoryRoot: root,
      changeSet: { files: [{ path: "src/a.ts", kind: "modified" }] },
      options: needsChange,
      severity: "error",
      analysis: { files: [] },
    } satisfies RuleContext)) as Finding[];
    expect(findings).toHaveLength(1);
    expect(findings[0]?.message).toMatch(/exist and be included/);
  });

  it("rejects unknown companion modes", () => {
    expect(() =>
      requiredFilesRule.validateOptions({
        requirements: [{ when: "src/**", require: ["x"], mode: "maybe" }],
      }),
    ).toThrow(/exists, changed, exists-and-changed/);
  });
});
