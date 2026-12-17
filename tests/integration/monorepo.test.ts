import { cp, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { EXIT_VIOLATIONS } from "../../src/cli/exit-codes.js";
import { runCli } from "../../src/cli/run.js";
import { analyzeWithImportClosure, PathResolver } from "../../src/index.js";
import { createTempRepo, gitMutate, writeRepoFile } from "../git/temp-repo.js";

const fixtureSource = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
  "fixtures",
  "monorepo",
);

describe("monorepo nested configs", () => {
  it("resolves package-local path aliases across nested tsconfigs", async () => {
    const resolver = new PathResolver({ repositoryRoot: fixtureSource });
    const analysis = await analyzeWithImportClosure({
      repositoryRoot: fixtureSource,
      seedPaths: ["packages/app/src/main.ts"],
      pathResolver: resolver,
    });

    const main = analysis.files.find((file) => file.filePath === "packages/app/src/main.ts");
    expect(main?.imports.find((entry) => entry.specifier === "@lib/core")?.resolvedPath).toBe(
      "packages/lib/src/index.ts",
    );
    expect(analysis.files.some((file) => file.filePath === "packages/lib/src/index.ts")).toBe(
      true,
    );
  });

  it("flags cross-package architecture violations via aliases in check", async () => {
    const { root } = await createTempRepo();
    await cp(fixtureSource, root, { recursive: true });
    await gitMutate(root, ["add", "-A"]);
    await gitMutate(root, ["commit", "-m", "fixture"]);

    const mainPath = "packages/app/src/main.ts";
    const original = await readFile(path.join(root, mainPath), "utf8");
    await writeRepoFile(root, mainPath, `${original}\n`);

    const result = await runCli(["check"], { cwd: root });
    expect(result.exitCode).toBe(EXIT_VIOLATIONS);
    expect(result.stdout).toMatch(/architecture-boundaries/);
    expect(result.stdout).toMatch(/must not import layer "lib"/);
  });
});
