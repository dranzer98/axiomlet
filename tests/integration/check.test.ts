import { mkdtemp, writeFile } from "node:fs/promises";
import { spawn } from "node:child_process";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { EXIT_ERROR, EXIT_SUCCESS, EXIT_VIOLATIONS } from "../../src/cli/exit-codes.js";
import { runCli } from "../../src/cli/run.js";
import { commitAll, createTempRepo, gitMutate, writeRepoFile } from "../git/temp-repo.js";

describe("axiomlet check integration", () => {
  it("exits 0 when configured rules find no error violations", async () => {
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

    expect(result.exitCode).toBe(EXIT_SUCCESS);
    expect(result.stdout).toMatch(/Loaded config: \.axiomlet\.yml/);
    expect(result.stdout).toMatch(/1 rule enabled/);
    expect(result.stdout).toMatch(/No policy violations found/);
    expect(result.stderr).toBe("");
  });

  it("reports forbidden imports with exit code 1", async () => {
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
    await commitAll(root, "add config");
    await writeRepoFile(root, "src/app.ts", 'import _ from "lodash";\nexport const x = _;\n');

    const result = await runCli(["check"], { cwd: root });

    expect(result.exitCode).toBe(EXIT_VIOLATIONS);
    expect(result.stdout).toMatch(/no-forbidden-imports/);
    expect(result.stdout).toMatch(/Forbidden import "lodash"/);
    expect(result.stdout).toMatch(/error=1/);
  });

  it("detects architecture boundary violations", async () => {
    const { root } = await createTempRepo();
    await writeFile(
      path.join(root, ".axiomlet.yml"),
      [
        "version: 1",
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
    await commitAll(root, "base");

    await writeRepoFile(
      root,
      "src/domain/a.ts",
      ['import { db } from "../infrastructure/db.js";', "export const a = db;", ""].join("\n"),
    );

    const result = await runCli(["check"], { cwd: root });
    expect(result.exitCode).toBe(EXIT_VIOLATIONS);
    expect(result.stdout).toMatch(/architecture-boundaries/);
  });

  it("enforces file-scope allow/deny policies", async () => {
    const { root } = await createTempRepo();
    await writeFile(
      path.join(root, ".axiomlet.yml"),
      [
        "version: 1",
        "rules:",
        "  file-scope:",
        "    severity: error",
        "    options:",
        "      allow:",
        "        - src/**",
        "      deny:",
        "        - src/secret/**",
        "",
      ].join("\n"),
      "utf8",
    );
    await commitAll(root, "config");
    await writeRepoFile(root, "docs/note.md", "# note\n");
    await writeRepoFile(root, "src/secret/key.ts", "export const k = 1;\n");

    const result = await runCli(["check"], { cwd: root });
    expect(result.exitCode).toBe(EXIT_VIOLATIONS);
    expect(result.stdout).toMatch(/file-scope/);
    expect(result.stdout).toMatch(/outside the allowed file-scope|denied by file-scope/);
  });

  it("requires tests for changed sources", async () => {
    const { root } = await createTempRepo();
    await writeFile(
      path.join(root, ".axiomlet.yml"),
      [
        "version: 1",
        "rules:",
        "  required-tests:",
        "    severity: error",
        "    options:",
        "      mappings:",
        "        - source: src/**/*.ts",
        "          test: tests/**/*.test.ts",
        "",
      ].join("\n"),
      "utf8",
    );
    await commitAll(root, "config");
    await writeRepoFile(root, "src/service.ts", "export const n = 1;\n");

    const result = await runCli(["check"], { cwd: root });
    expect(result.exitCode).toBe(EXIT_VIOLATIONS);
    expect(result.stdout).toMatch(/required-tests/);
    expect(result.stdout).toMatch(/tests\/service\.test\.ts/);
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
    expect(baseResult.exitCode).toBe(EXIT_SUCCESS);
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
    expect(stagedResult.exitCode).toBe(EXIT_SUCCESS);
    expect(stagedResult.stdout).toMatch(/Changed files \(staged\)/);
    expect(stagedResult.stdout).toMatch(/added=1/);
  });

  it("fails helpfully when config is missing", async () => {
    const { root } = await createTempRepo();
    const result = await runCli(["check"], { cwd: root });
    expect(result.exitCode).toBe(EXIT_ERROR);
    expect(result.stderr).toMatch(/No \.axiomlet\.yml/);
    expect(result.stderr).toMatch(/axiomlet init/);
  });

  it("emits JSON findings with --format json", async () => {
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
    await commitAll(root, "add config");
    await writeRepoFile(root, "src/app.ts", 'import _ from "lodash";\nexport const x = _;\n');

    const result = await runCli(["check", "--format", "json"], { cwd: root });
    expect(result.exitCode).toBe(EXIT_VIOLATIONS);
    const payload = JSON.parse(result.stdout) as {
      findings: Array<{ ruleId: string; severity: string; suggestion?: string }>;
      summary: { error: number; warning: number; info: number };
    };
    expect(payload.findings.some((f) => f.ruleId === "no-forbidden-imports")).toBe(true);
    expect(
      payload.findings.every((f) => typeof f.suggestion === "string" && f.suggestion.length > 0),
    ).toBe(true);
    expect(payload.summary.error).toBeGreaterThanOrEqual(1);
    expect(result.stdout).not.toMatch(/Loaded config/);
  });

  it("emits SARIF findings with --format sarif", async () => {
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
    await commitAll(root, "add config");
    await writeRepoFile(root, "src/app.ts", 'import _ from "lodash";\nexport const x = _;\n');

    const result = await runCli(["check", "--format", "sarif"], { cwd: root });
    expect(result.exitCode).toBe(EXIT_VIOLATIONS);
    const payload = JSON.parse(result.stdout) as {
      version: string;
      runs: Array<{
        tool: { driver: { name: string; version?: string } };
        results: Array<{
          ruleId: string;
          level: string;
          locations: Array<{ physicalLocation: { artifactLocation: { uri: string } } }>;
          properties?: { remediation: string };
        }>;
      }>;
    };
    expect(payload.version).toBe("2.1.0");
    expect(payload.runs[0]?.tool.driver.name).toBe("axiomlet");
    expect(payload.runs[0]?.tool.driver.version).toBeTruthy();
    expect(payload.runs[0]?.results.some((r) => r.ruleId === "no-forbidden-imports")).toBe(true);
    expect(payload.runs[0]?.results[0]?.level).toBe("error");
    expect(payload.runs[0]?.results[0]?.properties?.remediation).toBeTruthy();
    expect(result.stdout).not.toMatch(/Loaded config/);
  });

  it("filters findings with --severity error", async () => {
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
    await commitAll(root, "config");
    await writeRepoFile(root, "src/generated/out.ts", "export {};\n");

    const all = await runCli(["check"], { cwd: root });
    expect(all.exitCode).toBe(EXIT_SUCCESS);
    expect(all.stdout).toMatch(/protected-paths/);
    expect(all.stdout).toMatch(/warning=/);

    const filtered = await runCli(["check", "--severity", "error"], { cwd: root });
    expect(filtered.exitCode).toBe(EXIT_SUCCESS);
    expect(filtered.stdout).toMatch(/No policy violations found/);
    expect(filtered.stdout).not.toMatch(/protected-paths/);
  });

  it("fails outside a git repository", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "axiomlet-nongit-"));
    await writeFile(path.join(dir, ".axiomlet.yml"), "version: 1\nrules: {}\n");
    const result = await runCli(["check"], { cwd: dir });
    expect(result.exitCode).toBe(EXIT_ERROR);
    expect(result.stderr).toMatch(/Git repository/i);
  });

  it("rejects unknown rule ids", async () => {
    const { root } = await createTempRepo();
    await writeFile(
      path.join(root, ".axiomlet.yml"),
      "version: 1\nrules:\n  not-a-real-rule:\n    severity: error\n",
      "utf8",
    );
    await commitAll(root, "bad rule");
    const result = await runCli(["check"], { cwd: root });
    expect(result.exitCode).toBe(EXIT_ERROR);
    expect(result.stderr).toMatch(/Unknown rule "not-a-real-rule"/);
  });

  it("honors config suppressions with required reasons", async () => {
    const { root } = await createTempRepo();
    await writeFile(
      path.join(root, ".axiomlet.yml"),
      [
        "version: 1",
        "suppressions:",
        "  - rule: no-forbidden-imports",
        "    reason: Legacy vendor SDK still required",
        "    paths:",
        "      - src/legacy/**",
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
    await commitAll(root, "config");
    await writeRepoFile(root, "src/legacy/a.ts", 'import _ from "lodash";\nexport const x = _;\n');

    const result = await runCli(["check"], { cwd: root });
    expect(result.exitCode).toBe(EXIT_SUCCESS);
    expect(result.stdout).toMatch(/Suppressed: 1 finding/);
    expect(result.stdout).toMatch(/No policy violations found/);
  });

  it("honors inline suppressions with required reasons", async () => {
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
    await commitAll(root, "config");
    await writeRepoFile(
      root,
      "src/app.ts",
      [
        "// axiomlet-disable-next-line no-forbidden-imports -- temporary vendor use",
        'import _ from "lodash";',
        "export const x = _;",
        "",
      ].join("\n"),
    );

    const result = await runCli(["check"], { cwd: root });
    expect(result.exitCode).toBe(EXIT_SUCCESS);
    expect(result.stdout).toMatch(/Suppressed: 1 finding/);
  });

  it("requires changelog updates and honors suppression expiry", async () => {
    const { root } = await createTempRepo();
    await writeFile(
      path.join(root, ".axiomlet.yml"),
      [
        "version: 1",
        "suppressions:",
        "  - rule: changelog-required",
        "    reason: Temporary until release train",
        "    expires: 2020-01-01",
        "rules:",
        "  changelog-required:",
        "    severity: error",
        "    options:",
        "      when:",
        "        - src/**",
        "",
      ].join("\n"),
      "utf8",
    );
    await commitAll(root, "config");
    await writeRepoFile(root, "src/app.ts", "export {}\n");

    const result = await runCli(["check"], { cwd: root });
    expect(result.exitCode).toBe(EXIT_VIOLATIONS);
    expect(result.stdout).toMatch(/changelog-required/);
    expect(result.stdout).toMatch(/CHANGELOG\.md/);
  });

  it("enforces commit-message subjects against --base", async () => {
    const { root } = await createTempRepo();
    await writeFile(
      path.join(root, ".axiomlet.yml"),
      [
        "version: 1",
        "rules:",
        "  commit-message:",
        "    severity: error",
        "    options:",
        "      subjectPattern: '^(feat|fix): .+'",
        "      forbidPrefixes:",
        "        - WIP",
        "",
      ].join("\n"),
      "utf8",
    );
    await commitAll(root, "config");
    const baseSha = (await gitMutate(root, ["rev-parse", "HEAD"])).trim();

    await writeRepoFile(root, "src/app.ts", "export {}\n");
    await commitAll(root, "WIP: not ready");

    const result = await runCli(["check", "--base", baseSha], { cwd: root });
    expect(result.exitCode).toBe(EXIT_VIOLATIONS);
    expect(result.stdout).toMatch(/commit-message/);
    expect(result.stdout).toMatch(/WIP/);
  });

  it("reports commit-message when --base is absent", async () => {
    const { root } = await createTempRepo();
    await writeFile(
      path.join(root, ".axiomlet.yml"),
      [
        "version: 1",
        "rules:",
        "  commit-message:",
        "    severity: error",
        "    options:",
        "      subjectPattern: '^(feat|fix): .+'",
        "",
      ].join("\n"),
      "utf8",
    );
    await commitAll(root, "feat: config");
    await writeRepoFile(root, "src/app.ts", "export {}\n");

    const working = await runCli(["check"], { cwd: root });
    expect(working.exitCode).toBe(EXIT_VIOLATIONS);
    expect(working.stdout).toMatch(/commit-message/);
    expect(working.stdout).toMatch(/requires --base/);

    await gitMutate(root, ["add", "src/app.ts"]);
    const staged = await runCli(["check", "--staged"], { cwd: root });
    expect(staged.exitCode).toBe(EXIT_VIOLATIONS);
    expect(staged.stdout).toMatch(/requires --base/);
  });

  it("baselines known findings and still fails on new ones", async () => {
    const { root } = await createTempRepo();
    await writeFile(
      path.join(root, ".axiomlet.yml"),
      [
        "version: 1",
        "baseline: .axiomlet-baseline.json",
        "rules:",
        "  no-forbidden-imports:",
        "    severity: error",
        "    options:",
        "      forbidden:",
        "        - lodash",
        "        - underscore",
        "",
      ].join("\n"),
      "utf8",
    );
    await commitAll(root, "config");
    await writeRepoFile(root, "src/old.ts", 'import _ from "lodash";\nexport const a = _;\n');

    const update = await runCli(["baseline", "update"], { cwd: root });
    expect(update.exitCode).toBe(EXIT_SUCCESS);
    expect(update.stdout).toMatch(/Updated baseline/);

    const clean = await runCli(["check"], { cwd: root });
    expect(clean.exitCode).toBe(EXIT_SUCCESS);
    expect(clean.stdout).toMatch(/Baselined:/);

    await writeRepoFile(root, "src/new.ts", 'import us from "underscore";\nexport const b = us;\n');
    const failing = await runCli(["check"], { cwd: root });
    expect(failing.exitCode).toBe(EXIT_VIOLATIONS);
    expect(failing.stdout).toMatch(/underscore/);
    expect(failing.stdout).not.toMatch(/Forbidden import "lodash"/);
  });
});
