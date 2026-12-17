import { cp, mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { EXIT_SUCCESS, EXIT_VIOLATIONS } from "../../src/cli/exit-codes.js";
import { runCli } from "../../src/cli/run.js";
import { PLUGIN_API_VERSION, SUPPORTED_CONFIG_VERSION } from "../../src/index.js";
import { commitAll, createTempRepo, gitMutate, writeRepoFile } from "../git/temp-repo.js";

const monorepoFixture = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
  "fixtures",
  "monorepo",
);

describe("0.2.0 stability integration matrix", () => {
  it("keeps config and plugin API versions at 1", () => {
    expect(SUPPORTED_CONFIG_VERSION).toBe(1);
    expect(PLUGIN_API_VERSION).toBe(1);
  });

  it("combines packs, architecture report, and governance on one change set", async () => {
    const { root } = await createTempRepo();
    await mkdir(path.join(root, "packs", "governance"), { recursive: true });
    await writeFile(
      path.join(root, "packs", "governance", "axiomlet.pack.yml"),
      [
        "version: 1",
        "id: governance",
        "rules:",
        "  changelog-required:",
        "    severity: error",
        "    options:",
        "      when:",
        "        - src/**",
        "  commit-message:",
        "    severity: error",
        "    options:",
        "      subjectPattern: '^(feat|fix): .+'",
        "",
      ].join("\n"),
      "utf8",
    );
    await writeFile(
      path.join(root, ".axiomlet.yml"),
      [
        "version: 1",
        "packs:",
        "  - ./packs/governance",
        "rules:",
        "  architecture-boundaries:",
        "    severity: error",
        "    options:",
        "      layers:",
        "        - name: domain",
        "          paths:",
        "            - src/domain/**",
        "          mayImport:",
        "            - domain",
        "        - name: infrastructure",
        "          paths:",
        "            - src/infrastructure/**",
        "          mayImport:",
        "            - domain",
        "            - infrastructure",
        "",
      ].join("\n"),
      "utf8",
    );
    await writeRepoFile(root, "src/infrastructure/db.ts", 'export const db = "db";\n');
    await writeRepoFile(root, "CHANGELOG.md", "# Changelog\n\n## Unreleased\n");
    await commitAll(root, "feat: base");
    const baseSha = (await gitMutate(root, ["rev-parse", "HEAD"])).trim();

    await writeRepoFile(
      root,
      "src/domain/leak.ts",
      ['import { db } from "../infrastructure/db.js";', "export const leak = db;", ""].join("\n"),
    );
    await writeRepoFile(root, "CHANGELOG.md", "# Changelog\n\n## Unreleased\n\n- leak\n");
    await commitAll(root, "feat: add domain leak");

    const arch = await runCli(["architecture", "--format", "json", "--base", baseSha], {
      cwd: root,
    });
    expect(arch.exitCode).toBe(EXIT_SUCCESS);
    const report = JSON.parse(arch.stdout) as {
      edges: Array<{ from: string; to: string }>;
    };
    expect(
      report.edges.some(
        (edge) => edge.from === "src/domain/leak.ts" && edge.to === "src/infrastructure/db.ts",
      ),
    ).toBe(true);

    const check = await runCli(["check", "--base", baseSha], { cwd: root });
    expect(check.exitCode).toBe(EXIT_VIOLATIONS);
    expect(check.stdout).toMatch(/Packs loaded: 1/);
    expect(check.stdout).toMatch(/architecture-boundaries/);
    expect(check.stdout).toMatch(/must not import layer "infrastructure"/);
  });

  it("rejects expired suppressions while honoring active ones", async () => {
    const { root } = await createTempRepo();
    await writeFile(
      path.join(root, ".axiomlet.yml"),
      [
        "version: 1",
        "suppressions:",
        "  - rule: changelog-required",
        "    reason: Temporary until release train",
        "    expires: 2020-01-01",
        "  - rule: protected-paths",
        "    reason: Generated churn accepted",
        "    paths:",
        "      - src/generated/**",
        "rules:",
        "  changelog-required:",
        "    severity: error",
        "    options:",
        "      when:",
        "        - src/**",
        "  protected-paths:",
        "    severity: error",
        "    options:",
        "      paths:",
        "        - src/generated/**",
        "",
      ].join("\n"),
      "utf8",
    );
    await commitAll(root, "config");
    await writeRepoFile(root, "src/app.ts", "export {}\n");
    await writeRepoFile(root, "src/generated/out.ts", "export {}\n");

    const result = await runCli(["check"], { cwd: root });
    expect(result.exitCode).toBe(EXIT_VIOLATIONS);
    expect(result.stdout).toMatch(/changelog-required/);
    expect(result.stdout).not.toMatch(/Protected path/);
    expect(result.stdout).toMatch(/Suppressed: 1 finding/);
  });

  it("flags monorepo package-boundary style architecture via nested fixture", async () => {
    const { root } = await createTempRepo();
    await cp(monorepoFixture, root, { recursive: true });
    await gitMutate(root, ["add", "-A"]);
    await gitMutate(root, ["commit", "-m", "fixture"]);

    const mainPath = "packages/app/src/main.ts";
    const original = await readFile(path.join(root, mainPath), "utf8");
    await writeRepoFile(root, mainPath, `${original}\n`);

    const result = await runCli(["check"], { cwd: root });
    expect(result.exitCode).toBe(EXIT_VIOLATIONS);
    expect(result.stdout).toMatch(/architecture-boundaries/);
  });

  it("enforces package-boundaries with dependencyPath on indirect edges", async () => {
    const { root } = await createTempRepo();
    await writeFile(
      path.join(root, ".axiomlet.yml"),
      [
        "version: 1",
        "rules:",
        "  package-boundaries:",
        "    severity: error",
        "    options:",
        "      packages:",
        "        - name: app",
        "          paths:",
        "            - packages/app/**",
        "          mayImport:",
        "            - app",
        "        - name: lib",
        "          paths:",
        "            - packages/lib/**",
        "          mayImport:",
        "            - lib",
        "",
      ].join("\n"),
      "utf8",
    );
    await writeRepoFile(root, "packages/lib/src/index.ts", "export const value = 1;\n");
    await writeRepoFile(
      root,
      "packages/app/src/barrel.ts",
      'export { value } from "../../lib/src/index.js";\n',
    );
    await commitAll(root, "feat: packages");

    await writeRepoFile(
      root,
      "packages/app/src/main.ts",
      'import { value } from "./barrel.js";\nexport const main = value;\n',
    );

    const result = await runCli(["check", "--format", "json"], { cwd: root });
    expect(result.exitCode).toBe(EXIT_VIOLATIONS);
    const payload = JSON.parse(result.stdout) as {
      findings: Array<{ ruleId: string; dependencyPath?: string[] }>;
    };
    const finding = payload.findings.find((entry) => entry.ruleId === "package-boundaries");
    expect(finding).toBeDefined();
    expect(finding?.dependencyPath?.length).toBeGreaterThan(1);
  });
});
