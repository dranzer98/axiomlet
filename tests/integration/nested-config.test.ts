import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { EXIT_SUCCESS, EXIT_VIOLATIONS } from "../../src/cli/exit-codes.js";
import { runCli } from "../../src/cli/run.js";
import { commitAll, createTempRepo, writeRepoFile } from "../git/temp-repo.js";

describe("nested package configs", () => {
  it("applies package overrides and reports nested config count", async () => {
    const { root } = await createTempRepo();
    await writeFile(
      path.join(root, ".axiomlet.yml"),
      [
        "version: 1",
        "rules:",
        "  no-forbidden-imports:",
        "    severity: error",
        "    options:",
        "      forbidden:",
        "        - lodash",
        "  protected-paths:",
        "    severity: warning",
        "    options:",
        "      paths:",
        "        - packages/app/generated/**",
        "",
      ].join("\n"),
      "utf8",
    );
    await mkdir(path.join(root, "packages", "app"), { recursive: true });
    await writeFile(
      path.join(root, "packages", "app", ".axiomlet.yml"),
      [
        "version: 1",
        "rules:",
        "  protected-paths: false",
        "  no-forbidden-imports:",
        "    severity: warning",
        "    options:",
        "      forbidden:",
        "        - lodash",
        "",
      ].join("\n"),
      "utf8",
    );
    await commitAll(root, "configs");

    await writeRepoFile(
      root,
      "packages/app/src/main.ts",
      'import _ from "lodash";\nexport const x = _;\n',
    );
    await writeRepoFile(root, "packages/app/generated/out.ts", "export {};\n");

    const result = await runCli(["check"], { cwd: root });
    expect(result.stdout).toMatch(/Nested package configs: 1/);
    // protected-paths disabled in package; lodash is warning-only there.
    expect(result.exitCode).toBe(EXIT_SUCCESS);
    expect(result.stdout).toMatch(/no-forbidden-imports/);
    expect(result.stdout).toMatch(/warning=/);
    expect(result.stdout).not.toMatch(/protected-paths/);
  });

  it("keeps root errors for paths outside the nested package", async () => {
    const { root } = await createTempRepo();
    await writeFile(
      path.join(root, ".axiomlet.yml"),
      [
        "version: 1",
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
    await mkdir(path.join(root, "packages", "app"), { recursive: true });
    await writeFile(
      path.join(root, "packages", "app", ".axiomlet.yml"),
      [
        "version: 1",
        "suppressions:",
        "  - rule: no-forbidden-imports",
        "    reason: App migration still in progress",
        "    paths:",
        "      - packages/app/**",
        "rules: {}",
        "",
      ].join("\n"),
      "utf8",
    );
    await commitAll(root, "configs");

    await writeRepoFile(
      root,
      "packages/app/src/main.ts",
      'import _ from "lodash";\nexport const a = _;\n',
    );
    await writeRepoFile(root, "src/root.ts", 'import _ from "lodash";\nexport const b = _;\n');

    const result = await runCli(["check"], { cwd: root });
    expect(result.exitCode).toBe(EXIT_VIOLATIONS);
    expect(result.stdout).toMatch(/Suppressed: 1 finding/);
    expect(result.stdout).toMatch(/src\/root\.ts/);
    expect(result.stdout).not.toMatch(/packages\/app\/src\/main\.ts/);
  });
});
