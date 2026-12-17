import { mkdtemp, writeFile } from "node:fs/promises";
import { spawn } from "node:child_process";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { EXIT_ERROR } from "../../src/cli/exit-codes.js";
import { runCli } from "../../src/cli/run.js";
import { commitAll, createTempRepo, writeRepoFile } from "../git/temp-repo.js";

describe("axiomlet check integration", () => {
  it("loads config and reports git changes without inventing violations", async () => {
    const { root } = await createTempRepo();
    await writeFile(
      path.join(root, ".axiomlet.yml"),
      [
        "version: 1",
        "rules:",
        "  protected-paths:",
        "    severity: warning",
        "    options:",
        "      paths:",
        "        - src/generated/**",
        "",
      ].join("\n"),
      "utf8",
    );
    await commitAll(root, "add config");
    await writeRepoFile(root, "src/app.ts", "export {}\n");

    const result = await runCli(["check"], { cwd: root });

    expect(result.exitCode).toBe(EXIT_ERROR);
    expect(result.stdout).toMatch(/Loaded config: \.axiomlet\.yml/);
    expect(result.stdout).toMatch(/1 rule configured/);
    expect(result.stdout).toMatch(/Changed files \(working tree\):/);
    expect(result.stdout).toMatch(/Language analysis:/);
    expect(result.stdout).toMatch(/Policy evaluation is not implemented yet/);
    expect(result.stdout).not.toMatch(/violation/i);
    expect(result.stderr).toBe("");
  });

  it("analyzes changed TypeScript and JavaScript files without inventing rule findings", async () => {
    const { root } = await createTempRepo();
    await writeFile(path.join(root, ".axiomlet.yml"), "version: 1\nrules: {}\n", "utf8");
    await commitAll(root, "add config");
    await writeRepoFile(
      root,
      "src/app.ts",
      'import { helper } from "./helper.js";\nexport const x = helper;\n',
    );
    await writeRepoFile(
      root,
      "src/ui.jsx",
      'import React from "react";\nexport const A = () => <div />;\n',
    );
    await writeRepoFile(root, "notes.md", "# notes\n");

    const result = await runCli(["check"], { cwd: root });

    expect(result.exitCode).toBe(EXIT_ERROR);
    expect(result.stdout).toMatch(/Language analysis: 2 file\(s\) analyzed/);
    expect(result.stdout).toMatch(/imports=2/);
    expect(result.stdout).toMatch(/Policy evaluation is not implemented yet/);
    expect(result.stdout).not.toMatch(/no-forbidden-imports|architecture-boundaries|violation/i);
    expect(result.stderr).toBe("");
  });

  it("supports --staged and --base flags through the CLI", async () => {
    const { root } = await createTempRepo();
    await writeFile(path.join(root, ".axiomlet.yml"), "version: 1\nrules: {}\n", "utf8");
    await writeRepoFile(root, "tracked.ts", "1\n");
    await commitAll(root, "base");

    await writeRepoFile(root, "tracked.ts", "2\n");
    await commitAll(root, "change");

    const baseResult = await runCli(["check", "--base", "HEAD~1"], {
      cwd: root,
    });
    expect(baseResult.exitCode).toBe(EXIT_ERROR);
    expect(baseResult.stdout).toMatch(/Changed files \(base HEAD~1\)/);
    expect(baseResult.stdout).toMatch(/modified=1/);

    await writeRepoFile(root, "staged-only.ts", "x\n");
    await new Promise<void>((resolve, reject) => {
      const child = spawn("git", ["add", "staged-only.ts"], { cwd: root });
      child.on("error", reject);
      child.on("close", (code) =>
        code === 0 ? resolve() : reject(new Error(`git add failed: ${code}`)),
      );
    });

    const stagedResult = await runCli(["check", "--staged"], { cwd: root });
    expect(stagedResult.stdout).toMatch(/Changed files \(staged\)/);
    expect(stagedResult.stdout).toMatch(/added=1/);
  });

  it("fails helpfully when config is missing", async () => {
    const { root } = await createTempRepo();
    const result = await runCli(["check"], { cwd: root });
    expect(result.exitCode).toBe(EXIT_ERROR);
    expect(result.stderr).toMatch(/No \.axiomlet\.yml/);
  });

  it("fails outside a git repository", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "axiomlet-nongit-"));
    await writeFile(path.join(dir, ".axiomlet.yml"), "version: 1\nrules: {}\n");
    const result = await runCli(["check"], { cwd: dir });
    expect(result.exitCode).toBe(EXIT_ERROR);
    expect(result.stderr).toMatch(/Git repository/i);
  });
});
