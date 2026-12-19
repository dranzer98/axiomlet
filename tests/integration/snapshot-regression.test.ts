import { unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { runCli } from "../../src/cli/index.js";
import { commitAll, createTempRepo, gitMutate, writeRepoFile } from "../git/temp-repo.js";

const FORBIDDEN = `version: 1
rules:
  no-forbidden-imports:
    severity: error
    options:
      forbidden:
        - lodash
`;

const COMPANION = `version: 1
rules:
  required-tests:
    severity: error
    options:
      mappings:
        - source: "src/**/*.ts"
          test: "tests/**/*.test.ts"
`;

describe("snapshot correctness regression matrix", () => {
  it("working-tree, staged, and base checks see the matching snapshot for modified files", async () => {
    const { root } = await createTempRepo();
    await writeRepoFile(root, "src/app.ts", "export const app = 1;\n");
    await writeFile(path.join(root, ".axiomlet.yml"), FORBIDDEN, "utf8");
    await commitAll(root, "base");
    const baseSha = (await gitMutate(root, ["rev-parse", "HEAD"])).trim();

    await writeRepoFile(root, "src/app.ts", 'export const app = "staged";\n');
    await gitMutate(root, ["add", "src/app.ts"]);
    await writeRepoFile(root, "src/app.ts", 'import "lodash";\nexport const app = "dirty";\n');

    const working = await runCli(["check", "--format", "json"], { cwd: root });
    expect(working.exitCode).toBe(1);

    const staged = await runCli(["check", "--staged", "--format", "json"], { cwd: root });
    expect(staged.exitCode).toBe(0);

    await gitMutate(root, ["checkout", "--", "src/app.ts"]);
    await writeRepoFile(root, "src/app.ts", 'import "lodash";\nexport const app = 2;\n');
    await commitAll(root, "feature");
    await writeRepoFile(root, "src/app.ts", "export const app = 3;\n");
    const base = await runCli(["check", "--base", baseSha, "--format", "json"], { cwd: root });
    expect(base.exitCode).toBe(1);
  });

  it("tracks added, deleted, and renamed files on --base", async () => {
    const { root } = await createTempRepo();
    await writeRepoFile(root, "src/keep.ts", "export const keep = 1;\n");
    await writeRepoFile(root, "src/old.ts", "export const old = 1;\n");
    await writeFile(path.join(root, ".axiomlet.yml"), FORBIDDEN, "utf8");
    await commitAll(root, "base");
    const baseSha = (await gitMutate(root, ["rev-parse", "HEAD"])).trim();

    await writeRepoFile(root, "src/added.ts", 'import "lodash";\nexport const added = 1;\n');
    await gitMutate(root, ["mv", "src/old.ts", "src/renamed.ts"]);
    await unlink(path.join(root, "src/keep.ts"));
    await commitAll(root, "add delete rename");

    const result = await runCli(["check", "--base", baseSha], { cwd: root });
    expect(result.stdout).toMatch(/added=/);
    expect(result.stdout).toMatch(/deleted=/);
    expect(result.stdout).toMatch(/renamed=/);
    expect(result.exitCode).toBe(1);
  });

  it("required companions follow the selected snapshot", async () => {
    const { root } = await createTempRepo();
    await writeRepoFile(root, "src/app.ts", "export const app = 1;\n");
    await writeRepoFile(root, "tests/app.test.ts", "export {}\n");
    await writeFile(path.join(root, ".axiomlet.yml"), COMPANION, "utf8");
    await commitAll(root, "base");

    await writeRepoFile(root, "src/app.ts", "export const app = 2;\n");
    await gitMutate(root, ["add", "src/app.ts"]);
    await unlink(path.join(root, "tests/app.test.ts"));

    const staged = await runCli(["check", "--staged", "--format", "json"], { cwd: root });
    expect(staged.exitCode).toBe(0);

    const working = await runCli(["check", "--format", "json"], { cwd: root });
    expect(working.exitCode).toBe(1);
  });

  it("config snapshot stays on the trusted revision when the working tree weakens policy", async () => {
    const { root } = await createTempRepo();
    await writeRepoFile(root, "src/app.ts", "export const app = 1;\n");
    await writeFile(path.join(root, ".axiomlet.yml"), FORBIDDEN, "utf8");
    await commitAll(root, "base");
    const baseSha = (await gitMutate(root, ["rev-parse", "HEAD"])).trim();

    await writeRepoFile(root, "src/app.ts", 'import "lodash";\nexport const app = 2;\n');
    await commitAll(root, "feature");
    await writeFile(path.join(root, ".axiomlet.yml"), "version: 1\nrules: {}\n", "utf8");

    const result = await runCli(["check", "--base", baseSha, "--format", "json"], { cwd: root });
    expect(result.exitCode).toBe(1);
  });

  it("missing in-repo baseline on --base does not fall back to a candidate baseline file", async () => {
    const { root } = await createTempRepo();
    await writeRepoFile(root, "src/app.ts", 'import "lodash";\nexport const app = 1;\n');
    await writeFile(
      path.join(root, ".axiomlet.yml"),
      `${FORBIDDEN}baseline: .axiomlet-baseline.json\n`,
      "utf8",
    );
    await commitAll(root, "base names a baseline that is absent");
    const baseSha = (await gitMutate(root, ["rev-parse", "HEAD"])).trim();

    await writeRepoFile(root, "src/app.ts", 'import "lodash";\nexport const app = 2;\n');
    await commitAll(root, "feature");

    const failing = await runCli(["check", "--base", baseSha, "--format", "json"], { cwd: root });
    expect(failing.exitCode).toBe(1);
    const findings = JSON.parse(failing.stdout) as {
      findings: Array<{
        ruleId: string;
        filePath: string;
        message: string;
        location?: { line?: number; column?: number };
      }>;
    };

    await writeFile(
      path.join(root, ".axiomlet-baseline.json"),
      `${JSON.stringify(
        {
          version: 1,
          findings: findings.findings.map((finding) => ({
            ruleId: finding.ruleId,
            filePath: finding.filePath,
            message: finding.message,
            ...(finding.location !== undefined ? { location: finding.location } : {}),
          })),
        },
        null,
        2,
      )}\n`,
      "utf8",
    );

    await writeRepoFile(root, "src/app.ts", 'import "lodash";\nexport const app = 3;\n');
    const working = await runCli(["check", "--format", "json"], { cwd: root });
    expect(working.exitCode).toBe(0);

    const trusted = await runCli(["check", "--base", baseSha, "--format", "json"], { cwd: root });
    expect(trusted.exitCode).toBe(1);
  });

  it("baselines present on the trusted revision still apply after the candidate deletes the file", async () => {
    const { root } = await createTempRepo();
    await writeRepoFile(root, "src/app.ts", "export const app = 1;\n");
    await writeFile(
      path.join(root, ".axiomlet.yml"),
      `${FORBIDDEN}baseline: .axiomlet-baseline.json\n`,
      "utf8",
    );
    await commitAll(root, "base policy");
    await writeRepoFile(root, "src/app.ts", 'import "lodash";\nexport const app = 1;\n');
    const seed = await runCli(["check", "--format", "json"], { cwd: root });
    expect(seed.exitCode).toBe(1);
    const seedFindings = JSON.parse(seed.stdout) as {
      findings: Array<{
        ruleId: string;
        filePath: string;
        message: string;
        location?: { line?: number; column?: number };
      }>;
    };
    await writeFile(
      path.join(root, ".axiomlet-baseline.json"),
      `${JSON.stringify(
        {
          version: 1,
          findings: seedFindings.findings.map((finding) => ({
            ruleId: finding.ruleId,
            filePath: finding.filePath,
            message: finding.message,
            ...(finding.location !== undefined ? { location: finding.location } : {}),
          })),
        },
        null,
        2,
      )}\n`,
      "utf8",
    );
    await commitAll(root, "commit hiding baseline");
    const baseSha = (await gitMutate(root, ["rev-parse", "HEAD"])).trim();

    await unlink(path.join(root, ".axiomlet-baseline.json"));
    await writeRepoFile(root, "src/app.ts", 'import "lodash";\nexport const app = 2;\n');
    await commitAll(root, "candidate deletes baseline");

    const trusted = await runCli(["check", "--base", baseSha, "--format", "json"], { cwd: root });
    expect(trusted.exitCode).toBe(0);
  });

  it("baselines on --base come from the trusted revision, not a dirty working tree", async () => {
    const { root } = await createTempRepo();
    await writeRepoFile(root, "src/app.ts", 'import "lodash";\nexport const app = 1;\n');
    await writeFile(
      path.join(root, ".axiomlet.yml"),
      `${FORBIDDEN}baseline: .axiomlet-baseline.json\n`,
      "utf8",
    );
    await writeFile(
      path.join(root, ".axiomlet-baseline.json"),
      `${JSON.stringify({ version: 1, findings: [] }, null, 2)}\n`,
      "utf8",
    );
    await commitAll(root, "base with empty baseline");
    const baseSha = (await gitMutate(root, ["rev-parse", "HEAD"])).trim();

    await writeRepoFile(root, "src/app.ts", 'import "lodash";\nexport const app = 2;\n');
    await commitAll(root, "feature");

    const failing = await runCli(["check", "--base", baseSha, "--format", "json"], { cwd: root });
    expect(failing.exitCode).toBe(1);
    const findings = JSON.parse(failing.stdout) as {
      findings: Array<{ ruleId: string; filePath: string; message: string }>;
    };

    await writeFile(
      path.join(root, ".axiomlet-baseline.json"),
      `${JSON.stringify(
        {
          version: 1,
          findings: findings.findings.map((finding) => ({
            ruleId: finding.ruleId,
            filePath: finding.filePath,
            message: finding.message,
          })),
        },
        null,
        2,
      )}\n`,
      "utf8",
    );

    const trusted = await runCli(["check", "--base", baseSha, "--format", "json"], { cwd: root });
    expect(trusted.exitCode).toBe(1);
  });
});
