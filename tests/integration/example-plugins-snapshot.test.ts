import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { EXIT_SUCCESS, EXIT_VIOLATIONS } from "../../src/cli/exit-codes.js";
import { runCli } from "../../src/cli/run.js";
import { commitAll, createTempRepo, gitMutate, writeRepoFile } from "../git/temp-repo.js";

const repoRoot = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "..");

async function copyExamplePlugin(root: string, relativePath: string): Promise<void> {
  const { readFile } = await import("node:fs/promises");
  const source = await readFile(path.join(repoRoot, relativePath), "utf8");
  await mkdir(path.join(root, "examples", "plugins"), { recursive: true });
  await writeFile(path.join(root, relativePath), source, "utf8");
}

describe("example plugins snapshot reads", () => {
  it("no-todo-comments --staged reads the index, not a cleaned working tree", async () => {
    const { root } = await createTempRepo();
    await copyExamplePlugin(root, "examples/plugins/no-todo-comments.mjs");
    await writeRepoFile(root, "src/app.ts", "export const app = 1;\n");
    await writeFile(
      path.join(root, ".axiomlet.yml"),
      [
        "version: 1",
        "plugins:",
        "  - ./examples/plugins/no-todo-comments.mjs",
        "rules:",
        "  example/no-todo-comments:",
        "    severity: error",
        "",
      ].join("\n"),
      "utf8",
    );
    await commitAll(root, "config + plugin");

    await writeRepoFile(root, "src/app.ts", "export const app = 1; // TODO staged\n");
    await gitMutate(root, ["add", "src/app.ts"]);
    await writeRepoFile(root, "src/app.ts", "export const app = 1;\n");

    const staged = await runCli(["check", "--staged", "--format", "json"], { cwd: root });
    expect(staged.exitCode).toBe(EXIT_VIOLATIONS);
    expect(staged.stdout).toContain("TODO staged");

    const working = await runCli(["check", "--format", "json"], { cwd: root });
    expect(working.exitCode).toBe(EXIT_SUCCESS);
    expect(working.stdout).not.toContain("TODO staged");
  });

  it("no-todo-comments --staged ignores a dirty working-tree TODO", async () => {
    const { root } = await createTempRepo();
    await copyExamplePlugin(root, "examples/plugins/no-todo-comments.mjs");
    await writeRepoFile(root, "src/app.ts", "export const app = 1;\n");
    await writeFile(
      path.join(root, ".axiomlet.yml"),
      [
        "version: 1",
        "plugins:",
        "  - ./examples/plugins/no-todo-comments.mjs",
        "rules:",
        "  example/no-todo-comments:",
        "    severity: error",
        "",
      ].join("\n"),
      "utf8",
    );
    await commitAll(root, "config + plugin");

    await writeRepoFile(root, "src/app.ts", "export const app = 2;\n");
    await gitMutate(root, ["add", "src/app.ts"]);
    await writeRepoFile(root, "src/app.ts", "export const app = 2; // TODO dirty\n");

    const staged = await runCli(["check", "--staged", "--format", "json"], { cwd: root });
    expect(staged.exitCode).toBe(EXIT_SUCCESS);
    expect(staged.stdout).not.toContain("TODO dirty");
  });

  it("no-todo-comments --base reads HEAD, not a dirty working tree", async () => {
    const { root } = await createTempRepo();
    await copyExamplePlugin(root, "examples/plugins/no-todo-comments.mjs");
    await writeRepoFile(root, "src/app.ts", "export const app = 1;\n");
    await writeFile(
      path.join(root, ".axiomlet.yml"),
      [
        "version: 1",
        "plugins:",
        "  - ./examples/plugins/no-todo-comments.mjs",
        "rules:",
        "  example/no-todo-comments:",
        "    severity: error",
        "",
      ].join("\n"),
      "utf8",
    );
    await commitAll(root, "config + plugin");

    await writeRepoFile(root, "src/app.ts", "export const app = 2; // TODO head\n");
    await commitAll(root, "add todo");
    await writeRepoFile(root, "src/app.ts", "export const app = 2;\n");

    const based = await runCli(["check", "--base", "HEAD~1", "--format", "json"], { cwd: root });
    expect(based.exitCode).toBe(EXIT_VIOLATIONS);
    expect(based.stdout).toContain("TODO head");
  });

  it("plaintext-analyzer --staged reads the index when the working tree file is gone", async () => {
    const { root } = await createTempRepo();
    await copyExamplePlugin(root, "examples/plugins/plaintext-analyzer.mjs");
    await writeRepoFile(root, "notes.txt", "hello\n");
    await writeFile(
      path.join(root, ".axiomlet.yml"),
      [
        "version: 1",
        "plugins:",
        "  - ./examples/plugins/plaintext-analyzer.mjs",
        "rules:",
        "  protected-paths:",
        "    severity: warning",
        "    options:",
        "      paths:",
        '        - "generated/**"',
        "",
      ].join("\n"),
      "utf8",
    );
    await commitAll(root, "config + plugin");

    await writeRepoFile(root, "notes.txt", "hello staged\n");
    await gitMutate(root, ["add", "notes.txt"]);
    const { unlink } = await import("node:fs/promises");
    await unlink(path.join(root, "notes.txt"));

    const staged = await runCli(["architecture", "--staged", "--format", "json"], { cwd: root });
    expect(staged.exitCode).toBe(EXIT_SUCCESS);
    expect(staged.stdout).not.toContain("Unable to read notes.txt");
  });
});
