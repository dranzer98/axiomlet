import { describe, expect, it } from "vitest";
import { EXIT_ERROR, EXIT_SUCCESS } from "../../src/cli/exit-codes.js";
import { runCli } from "../../src/cli/run.js";
import { PACKAGE_VERSION } from "../../src/cli/package-meta.js";

describe("runCli", () => {
  it("prints version", async () => {
    const result = await runCli(["--version"]);
    expect(result.exitCode).toBe(EXIT_SUCCESS);
    expect(result.stdout).toContain(PACKAGE_VERSION);
  });

  it("prints help", async () => {
    const result = await runCli(["--help"]);
    expect(result.exitCode).toBe(EXIT_SUCCESS);
    expect(result.stdout).toContain("Usage:");
    expect(result.stdout).toContain("check");
    expect(result.stdout).toContain("--staged");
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
    expect(result.stdout).not.toMatch(/require-tests-for-changes|no-circular-dependencies/);
  });

  it("does not fake policy evaluation for init", async () => {
    const result = await runCli(["init"]);
    expect(result.exitCode).toBe(EXIT_ERROR);
    expect(result.stderr).toMatch(/not implemented yet/i);
  });

  it("rejects combining --staged and --base", async () => {
    const result = await runCli(["check", "--staged", "--base", "main"]);
    expect(result.exitCode).toBe(EXIT_ERROR);
    expect(result.stderr).toMatch(/cannot be used together/i);
  });
});
