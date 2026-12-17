import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { EXIT_ERROR, EXIT_VIOLATIONS } from "../../src/cli/exit-codes.js";
import { runCli } from "../../src/cli/run.js";
import { commitAll, createTempRepo, writeRepoFile } from "../git/temp-repo.js";

describe("axiomlet packs integration", () => {
  it("applies a local pack and reports Packs loaded", async () => {
    const { root } = await createTempRepo();
    await mkdir(path.join(root, "packs", "strict"), { recursive: true });
    await writeFile(
      path.join(root, "packs", "strict", "axiomlet.pack.yml"),
      [
        "version: 1",
        "id: strict",
        "rules:",
        "  no-forbidden-imports:",
        "    severity: error",
        "    options:",
        "      forbidden:",
        "        - lodash",
        "",
      ].join("\n"),
      "utf8",
    );
    await writeFile(
      path.join(root, ".axiomlet.yml"),
      ["version: 1", "packs:", "  - ./packs/strict", "rules: {}", ""].join("\n"),
      "utf8",
    );
    await commitAll(root, "config");
    await writeRepoFile(root, "src/app.ts", 'import _ from "lodash";\nexport const x = _;\n');

    const result = await runCli(["check"], { cwd: root });
    expect(result.exitCode).toBe(EXIT_VIOLATIONS);
    expect(result.stdout).toMatch(/Packs loaded: 1/);
    expect(result.stdout).toMatch(/no-forbidden-imports/);
  });

  it("exits 2 when a pack is missing", async () => {
    const { root } = await createTempRepo();
    await writeFile(
      path.join(root, ".axiomlet.yml"),
      ["version: 1", "packs:", "  - ./packs/does-not-exist", "rules: {}", ""].join("\n"),
      "utf8",
    );
    await commitAll(root, "config");
    await writeRepoFile(root, "src/app.ts", "export {}\n");

    const result = await runCli(["check"], { cwd: root });
    expect(result.exitCode).toBe(EXIT_ERROR);
    expect(result.stderr).toMatch(/Policy pack not found|not found/i);
  });
});
