import { cp, mkdtemp } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { EXIT_SUCCESS, EXIT_VIOLATIONS } from "../../src/cli/exit-codes.js";
import { runCli } from "../../src/cli/run.js";
import { commitAll, gitMutate } from "../git/temp-repo.js";

const exampleRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../../examples/pilot-demo",
);

async function copyBaseline(dest: string): Promise<void> {
  for (const entry of [".axiomlet.yml", "src", "tests", "db", "docs"]) {
    await cp(path.join(exampleRoot, entry), path.join(dest, entry), { recursive: true });
  }
}

async function applyCase(dest: string, caseName: "pass" | "fail"): Promise<void> {
  await cp(path.join(exampleRoot, "cases", caseName), dest, { recursive: true });
  await gitMutate(dest, ["checkout", "-b", `demo/${caseName}`]);
  await commitAll(dest, `demo ${caseName}`);
}

async function checkAgainstMain(dest: string): Promise<{ exitCode: number; stdout: string }> {
  const previous = process.cwd();
  process.chdir(dest);
  try {
    const result = await runCli(["check", "--base", "main"]);
    return { exitCode: result.exitCode, stdout: result.stdout };
  } finally {
    process.chdir(previous);
  }
}

describe("examples/pilot-demo", () => {
  it("fails when a new source file is added without companions", async () => {
    const dest = await mkdtemp(path.join(os.tmpdir(), "axiomlet-pilot-fail-"));
    await gitMutate(dest, ["init", "-b", "main"]);
    await copyBaseline(dest);
    await commitAll(dest, "base");
    await applyCase(dest, "fail");

    const result = await checkAgainstMain(dest);
    expect(result.exitCode).toBe(EXIT_VIOLATIONS);
    expect(result.stdout).toContain("required-tests");
    expect(result.stdout).toContain("src/domain/invite.ts");
    expect(result.stdout).toContain("tests/domain/invite.test.ts");
  });

  it("passes when a new source file includes required companions", async () => {
    const dest = await mkdtemp(path.join(os.tmpdir(), "axiomlet-pilot-pass-"));
    await gitMutate(dest, ["init", "-b", "main"]);
    await copyBaseline(dest);
    await commitAll(dest, "base");
    await applyCase(dest, "pass");

    const result = await checkAgainstMain(dest);
    expect(result.exitCode).toBe(EXIT_SUCCESS);
    expect(result.stdout).toContain("No policy violations found.");
  });
});
