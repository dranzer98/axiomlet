import { access, mkdtemp, readFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { EXIT_ERROR, EXIT_SUCCESS } from "../../src/cli/exit-codes.js";
import { runCli } from "../../src/cli/run.js";
import { PACKAGE_VERSION } from "../../src/cli/package-meta.js";
import { createTempRepo } from "../git/temp-repo.js";

describe("runCli", () => {
  it("prints version", async () => {
    const result = await runCli(["--version"]);
    expect(result.exitCode).toBe(EXIT_SUCCESS);
    expect(result.stdout).toContain(PACKAGE_VERSION);
  });

  it("prints help with format and severity options", async () => {
    const result = await runCli(["--help"]);
    expect(result.exitCode).toBe(EXIT_SUCCESS);
    expect(result.stdout).toContain("Usage:");
    expect(result.stdout).toContain("check");
    expect(result.stdout).toContain("--staged");
    expect(result.stdout).toContain("--policy-ref");
    expect(result.stdout).toContain("--config");
    expect(result.stdout).toContain("--format");
    expect(result.stdout).toContain("--severity");
    expect(result.stdout).toContain("--baseline");
    expect(result.stdout).toContain("baseline update");
    expect(result.stdout).toContain("axiomlet init");
  });

  it("rejects unknown commands and flags", async () => {
    expect((await runCli(["nope"])).exitCode).toBe(EXIT_ERROR);
    expect((await runCli(["check", "--wat"])).exitCode).toBe(EXIT_ERROR);
  });

  it("lists builtin rules", async () => {
    const result = await runCli(["rules"]);
    expect(result.exitCode).toBe(EXIT_SUCCESS);
    expect(result.stdout).toMatch(/no-forbidden-imports/);
    expect(result.stdout).toMatch(/architecture-boundaries/);
    expect(result.stdout).toMatch(/protected-paths/);
    expect(result.stdout).toMatch(/required-tests/);
    expect(result.stdout).toMatch(/file-scope/);
    expect(result.stdout).toMatch(/dependency-allowlist/);
    expect(result.stdout).toMatch(/no-circular-dependencies/);
    expect(result.stdout).toMatch(/required-files/);
    expect(result.stdout).toMatch(/ownership/);
    expect(result.stdout).toMatch(/naming-conventions/);
    expect(result.stdout).toMatch(/changelog-required/);
    expect(result.stdout).toMatch(/documentation-required/);
    expect(result.stdout).toMatch(/required-migrations/);
    expect(result.stdout).toMatch(/commit-message/);
    expect(result.stdout).toMatch(/package-boundaries/);
    expect(result.stdout).not.toMatch(/require-tests-for-changes/);
  });

  it("scaffolds .axiomlet.yml with init", async () => {
    const { root } = await createTempRepo();
    const result = await runCli(["init"], { cwd: root });
    expect(result.exitCode).toBe(EXIT_SUCCESS);
    expect(result.stdout).toMatch(/Created \.axiomlet\.yml/);
    const text = await readFile(path.join(root, ".axiomlet.yml"), "utf8");
    expect(text).toContain("version: 1");
    expect(text).toContain("no-forbidden-imports");
    expect(text).toContain("architecture-boundaries");
  });

  it("refuses to overwrite existing config without --force", async () => {
    const { root } = await createTempRepo();
    await runCli(["init"], { cwd: root });
    const again = await runCli(["init"], { cwd: root });
    expect(again.exitCode).toBe(EXIT_ERROR);
    expect(again.stderr).toMatch(/already exists/);
    expect(again.stderr).toMatch(/--force/);
  });

  it("overwrites with --force", async () => {
    const { root } = await createTempRepo();
    await runCli(["init"], { cwd: root });
    const forced = await runCli(["init", "--force"], { cwd: root });
    expect(forced.exitCode).toBe(EXIT_SUCCESS);
    await access(path.join(root, ".axiomlet.yml"));
  });

  it("writes init relative to cwd outside a git repo", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "axiomlet-init-"));
    const result = await runCli(["init"], { cwd: dir });
    expect(result.exitCode).toBe(EXIT_SUCCESS);
    const text = await readFile(path.join(dir, ".axiomlet.yml"), "utf8");
    expect(text).toContain("version: 1");
  });

  it("rejects combining --staged and --base", async () => {
    const result = await runCli(["check", "--staged", "--base", "main"]);
    expect(result.exitCode).toBe(EXIT_ERROR);
    expect(result.stderr).toMatch(/cannot be used together/i);
  });

  it("rejects invalid --format and --severity values", async () => {
    const format = await runCli(["check", "--format", "xml"]);
    expect(format.exitCode).toBe(EXIT_ERROR);
    expect(format.stderr).toMatch(/--format/);

    const severity = await runCli(["check", "--severity=critical"]);
    expect(severity.exitCode).toBe(EXIT_ERROR);
    expect(severity.stderr).toMatch(/--severity/);
  });
});
