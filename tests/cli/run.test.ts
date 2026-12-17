import { describe, expect, it } from "vitest";
import { EXIT_ERROR, EXIT_SUCCESS } from "../../src/cli/exit-codes.js";
import { runCli } from "../../src/cli/run.js";
import { PACKAGE_VERSION } from "../../src/cli/package-meta.js";

describe("runCli", () => {
  it("prints version", () => {
    const result = runCli(["--version"]);
    expect(result.exitCode).toBe(EXIT_SUCCESS);
    expect(result.stdout).toContain(PACKAGE_VERSION);
  });

  it("prints help", () => {
    const result = runCli(["--help"]);
    expect(result.exitCode).toBe(EXIT_SUCCESS);
    expect(result.stdout).toContain("Usage:");
    expect(result.stdout).toContain("check");
    expect(result.stdout).toContain("--staged");
  });

  it("rejects unknown commands and flags", () => {
    expect(runCli(["nope"]).exitCode).toBe(EXIT_ERROR);
    expect(runCli(["check", "--wat"]).exitCode).toBe(EXIT_ERROR);
  });

  it("does not fake policy evaluation for check/init/rules", () => {
    for (const argv of [
      ["check"],
      ["check", "--staged"],
      ["check", "--base", "main"],
      ["init"],
      ["rules"],
    ]) {
      const result = runCli(argv);
      expect(result.exitCode).toBe(EXIT_ERROR);
      expect(result.stderr).toMatch(/not implemented yet/i);
      expect(result.stdout).not.toMatch(/violation/i);
    }
  });

  it("rejects combining --staged and --base", () => {
    const result = runCli(["check", "--staged", "--base", "main"]);
    expect(result.exitCode).toBe(EXIT_ERROR);
    expect(result.stderr).toMatch(/cannot be used together/i);
  });
});
