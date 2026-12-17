import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import type { Finding, RuleContext } from "../../src/index.js";
import { requiredMigrationsRule } from "../../src/rules/index.js";

async function tempRoot(): Promise<string> {
  return mkdtemp(path.join(os.tmpdir(), "axiomlet-required-migrations-"));
}

describe("required-migrations", () => {
  it("validates mappings", () => {
    expect(() => requiredMigrationsRule.validateOptions({})).toThrow(/mappings/);
  });

  it("requires companions to exist on disk", async () => {
    const root = await tempRoot();
    await mkdir(path.join(root, "db", "migrations"), { recursive: true });
    await writeFile(path.join(root, "db", "migrations", "001.up.sql"), "SELECT 1;\n");

    const findings = (await requiredMigrationsRule.evaluate({
      repositoryRoot: root,
      changeSet: { files: [{ path: "db/migrations/001.up.sql", kind: "modified" }] },
      options: requiredMigrationsRule.validateOptions({
        mappings: [
          {
            when: "db/migrations/*.up.sql",
            require: ["db/migrations/*.down.sql"],
          },
        ],
      }),
      severity: "error",
      analysis: { files: [] },
    } satisfies RuleContext)) as Finding[];

    expect(findings).toHaveLength(1);
    expect(findings[0]?.message).toMatch(/001\.down\.sql/);
  });

  it("requires companions in the change set when a migration is added", async () => {
    const root = await tempRoot();
    await mkdir(path.join(root, "db", "migrations"), { recursive: true });
    await writeFile(path.join(root, "db", "migrations", "001.up.sql"), "SELECT 1;\n");
    await writeFile(path.join(root, "db", "migrations", "001.down.sql"), "SELECT 0;\n");

    const findings = (await requiredMigrationsRule.evaluate({
      repositoryRoot: root,
      changeSet: { files: [{ path: "db/migrations/001.up.sql", kind: "added" }] },
      options: requiredMigrationsRule.validateOptions({
        mappings: [
          {
            when: "db/migrations/*.up.sql",
            require: ["db/migrations/*.down.sql"],
          },
        ],
      }),
      severity: "error",
      analysis: { files: [] },
    } satisfies RuleContext)) as Finding[];

    expect(findings).toHaveLength(1);
    expect(findings[0]?.message).toMatch(/same change set/);
  });

  it("passes when an added migration includes its companion", async () => {
    const root = await tempRoot();
    await mkdir(path.join(root, "db", "migrations"), { recursive: true });
    await writeFile(path.join(root, "db", "migrations", "001.up.sql"), "SELECT 1;\n");
    await writeFile(path.join(root, "db", "migrations", "001.down.sql"), "SELECT 0;\n");

    const findings = (await requiredMigrationsRule.evaluate({
      repositoryRoot: root,
      changeSet: {
        files: [
          { path: "db/migrations/001.up.sql", kind: "added" },
          { path: "db/migrations/001.down.sql", kind: "added" },
        ],
      },
      options: requiredMigrationsRule.validateOptions({
        mappings: [
          {
            when: "db/migrations/*.up.sql",
            require: ["db/migrations/*.down.sql"],
          },
        ],
      }),
      severity: "error",
      analysis: { files: [] },
    } satisfies RuleContext)) as Finding[];

    expect(findings).toHaveLength(0);
  });
});
