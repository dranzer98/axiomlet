import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { EXIT_ERROR, EXIT_SUCCESS } from "../../src/cli/exit-codes.js";
import { runCli } from "../../src/cli/run.js";
import { commitAll, createTempRepo, writeRepoFile } from "../git/temp-repo.js";

const EXAMPLE_RULE_PLUGIN = [
  "export const axiomletPlugin = {",
  "  pluginApiVersion: 1,",
  "  rules: [{",
  '    id: "example/no-todo-comments",',
  '    description: "Flag TODO comments",',
  '    defaultSeverity: "warning",',
  "    validateOptions(options) {",
  "      if (options && Object.keys(options).length > 0) {",
  '        throw new Error("no options");',
  "      }",
  "      return {};",
  "    },",
  "    async evaluate(context) {",
  '      const { readFile } = await import("node:fs/promises");',
  '      const path = await import("node:path");',
  "      const findings = [];",
  "      for (const file of context.changeSet.files) {",
  '        if (file.kind === "deleted") continue;',
  "        const absolute = path.join(context.repositoryRoot, file.path);",
  "        let content;",
  "        try { content = await readFile(absolute, 'utf8'); } catch { continue; }",
  "        const lines = content.split(/\\r?\\n/);",
  "        for (let i = 0; i < lines.length; i++) {",
  "          const line = lines[i] ?? '';",
  "          if (!/\\bTODO\\b/.test(line)) continue;",
  "          findings.push({",
  "            ruleId: this.id,",
  "            severity: context.severity,",
  "            filePath: file.path,",
  "            message: `TODO: ${line.trim()}`,",
  "            location: { line: i + 1, column: 1 },",
  "          });",
  "        }",
  "      }",
  "      return findings;",
  "    },",
  "  }],",
  "};",
  "",
].join("\n");

describe("plugin integration", () => {
  it("loads a plugin rule and reports findings", async () => {
    const { root } = await createTempRepo();
    await mkdir(path.join(root, "plugins"), { recursive: true });
    await writeFile(path.join(root, "plugins/todo.mjs"), EXAMPLE_RULE_PLUGIN, "utf8");
    await writeFile(
      path.join(root, ".axiomlet.yml"),
      [
        "version: 1",
        "plugins:",
        "  - ./plugins/todo.mjs",
        "rules:",
        "  example/no-todo-comments:",
        "    severity: warning",
        "",
      ].join("\n"),
      "utf8",
    );
    await commitAll(root, "config + plugin");
    await writeRepoFile(root, "src/app.ts", "export const x = 1; // TODO: finish\n");

    const result = await runCli(["check"], { cwd: root });

    expect(result.exitCode).toBe(EXIT_SUCCESS);
    expect(result.stdout).toMatch(/Plugins loaded: 1/);
    expect(result.stdout).toMatch(/example\/no-todo-comments/);
    expect(result.stdout).toMatch(/TODO: finish/);
    expect(result.stderr).toBe("");
  });

  it("exits 2 when a plugin module is missing", async () => {
    const { root } = await createTempRepo();
    await writeFile(
      path.join(root, ".axiomlet.yml"),
      [
        "version: 1",
        "plugins:",
        "  - ./plugins/missing.mjs",
        "rules:",
        "  protected-paths:",
        "    severity: warning",
        "    options:",
        "      paths:",
        "        - generated/**",
        "",
      ].join("\n"),
      "utf8",
    );
    await commitAll(root, "bad plugin path");
    await writeRepoFile(root, "src/app.ts", "export {}\n");

    const result = await runCli(["check"], { cwd: root });

    expect(result.exitCode).toBe(EXIT_ERROR);
    expect(result.stderr).toMatch(/Failed to load plugins/);
    expect(result.stderr).toMatch(/Plugin module not found/);
  });

  it("exits 2 when a plugin fails shape validation", async () => {
    const { root } = await createTempRepo();
    await mkdir(path.join(root, "plugins"), { recursive: true });
    await writeFile(
      path.join(root, "plugins/bad.mjs"),
      "export const axiomletPlugin = { pluginApiVersion: 1 };\n",
      "utf8",
    );
    await writeFile(
      path.join(root, ".axiomlet.yml"),
      ["version: 1", "plugins:", "  - ./plugins/bad.mjs", "rules: {}", ""].join("\n"),
      "utf8",
    );
    await commitAll(root, "invalid plugin");
    await writeRepoFile(root, "src/app.ts", "export {}\n");

    const result = await runCli(["check"], { cwd: root });

    expect(result.exitCode).toBe(EXIT_ERROR);
    expect(result.stderr).toMatch(/Failed to load plugins/);
    expect(result.stderr).toMatch(/at least one rule or analyzer/);
  });

  it("exits 2 when config enables an unknown plugin rule without loading it", async () => {
    const { root } = await createTempRepo();
    await writeFile(
      path.join(root, ".axiomlet.yml"),
      ["version: 1", "rules:", "  example/missing-rule:", "    severity: error", ""].join("\n"),
      "utf8",
    );
    await commitAll(root, "unknown rule");
    await writeRepoFile(root, "src/app.ts", "export {}\n");

    const result = await runCli(["check"], { cwd: root });

    expect(result.exitCode).toBe(EXIT_ERROR);
    expect(result.stderr).toMatch(/Unknown rule "example\/missing-rule"/);
  });
});
