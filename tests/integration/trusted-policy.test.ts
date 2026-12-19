import { mkdtemp, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { EXIT_ERROR } from "../../src/cli/exit-codes.js";
import { runCli } from "../../src/cli/index.js";
import { commitAll, createTempRepo, gitMutate, writeRepoFile } from "../git/temp-repo.js";

const STRICT_POLICY = `version: 1
rules:
  no-forbidden-imports:
    severity: error
    options:
      forbidden:
        - lodash
`;

const WEAK_POLICY = "version: 1\nrules: {}\n";

async function seedStrictRepo(): Promise<{ root: string; baseSha: string }> {
  const { root } = await createTempRepo();
  await writeRepoFile(root, "src/app.ts", "export const app = 1;\n");
  await writeRepoFile(root, ".axiomlet.yml", STRICT_POLICY);
  await commitAll(root, "base");
  const baseSha = (await gitMutate(root, ["rev-parse", "HEAD"])).trim();
  return { root, baseSha };
}

describe("trusted policy revision", () => {
  it("base check still flags a violation when HEAD weakens policy", async () => {
    const { root, baseSha } = await seedStrictRepo();

    await writeRepoFile(root, "src/app.ts", 'import "lodash";\nexport const app = 2;\n');
    await writeRepoFile(root, ".axiomlet.yml", WEAK_POLICY);
    await commitAll(root, "weaken policy and add forbidden import");

    const result = await runCli(["check", "--base", baseSha], { cwd: root });
    expect(result.exitCode).toBe(1);
    expect(result.stdout).toMatch(/Policy source:/);
    expect(result.stdout).toContain(baseSha);
    expect(result.stdout).toMatch(/no-forbidden-imports/);
  });

  it("policy-ref HEAD evaluates candidate policy for local preview", async () => {
    const { root, baseSha } = await seedStrictRepo();

    await writeRepoFile(root, "src/app.ts", 'import "lodash";\nexport const app = 2;\n');
    await writeRepoFile(root, ".axiomlet.yml", WEAK_POLICY);
    await commitAll(root, "weaken policy and add forbidden import");

    const trusted = await runCli(["check", "--base", baseSha, "--format", "json"], {
      cwd: root,
    });
    expect(trusted.exitCode).toBe(1);

    const preview = await runCli(
      ["check", "--base", baseSha, "--policy-ref", "HEAD", "--format", "json"],
      { cwd: root },
    );
    expect(preview.exitCode).toBe(0);
    const json = JSON.parse(preview.stdout) as { findings: unknown[] };
    expect(json.findings).toHaveLength(0);
  });

  it("explicit --config path is the trusted root policy", async () => {
    const { root, baseSha } = await seedStrictRepo();

    await writeRepoFile(root, "src/app.ts", 'import "lodash";\nexport const app = 2;\n');
    await writeRepoFile(root, ".axiomlet.yml", WEAK_POLICY);
    await commitAll(root, "weaken policy and add forbidden import");

    const trustedDir = await mkdtemp(path.join(os.tmpdir(), "axiomlet-trusted-"));
    const trustedPath = path.join(trustedDir, ".axiomlet.yml");
    await writeFile(trustedPath, STRICT_POLICY, "utf8");

    const result = await runCli(
      ["check", "--base", baseSha, "--config", trustedPath, "--format", "json"],
      { cwd: root },
    );
    expect(result.exitCode).toBe(1);
    const json = JSON.parse(result.stdout) as {
      findings: Array<{ ruleId: string }>;
    };
    expect(json.findings.some((f) => f.ruleId === "no-forbidden-imports")).toBe(true);
  });

  it("working-tree and staged checks still load local policy", async () => {
    const { root } = await seedStrictRepo();

    await writeRepoFile(root, "src/app.ts", 'import "lodash";\nexport const app = 2;\n');
    await writeRepoFile(root, ".axiomlet.yml", WEAK_POLICY);

    const working = await runCli(["check", "--format", "json"], { cwd: root });
    expect(working.exitCode).toBe(0);

    await gitMutate(root, ["add", "src/app.ts", ".axiomlet.yml"]);
    const staged = await runCli(["check", "--staged", "--format", "json"], { cwd: root });
    expect(staged.exitCode).toBe(0);
  });

  it("nested package policy on HEAD cannot weaken a --base check", async () => {
    const { root } = await createTempRepo();
    await writeRepoFile(root, ".axiomlet.yml", STRICT_POLICY);
    await writeRepoFile(root, "packages/app/.axiomlet.yml", STRICT_POLICY);
    await writeRepoFile(root, "packages/app/src/app.ts", "export const app = 1;\n");
    await commitAll(root, "base");
    const baseSha = (await gitMutate(root, ["rev-parse", "HEAD"])).trim();

    await writeRepoFile(
      root,
      "packages/app/.axiomlet.yml",
      "version: 1\nrules:\n  no-forbidden-imports: false\n",
    );
    await writeRepoFile(
      root,
      "packages/app/src/app.ts",
      'import "lodash";\nexport const app = 2;\n',
    );
    await commitAll(root, "weaken nested policy");

    const result = await runCli(["check", "--base", baseSha, "--format", "json"], {
      cwd: root,
    });
    expect(result.exitCode).toBe(1);
    const json = JSON.parse(result.stdout) as {
      findings: Array<{ ruleId: string }>;
    };
    expect(json.findings.some((f) => f.ruleId === "no-forbidden-imports")).toBe(true);
  });

  it("fails closed when the trusted revision has no policy file", async () => {
    const { root } = await createTempRepo();
    await writeRepoFile(root, "src/app.ts", "export const app = 1;\n");
    await commitAll(root, "no policy yet");
    const baseSha = (await gitMutate(root, ["rev-parse", "HEAD"])).trim();

    await writeRepoFile(root, ".axiomlet.yml", STRICT_POLICY);
    await writeRepoFile(root, "src/app.ts", "export const app = 2;\n");
    await commitAll(root, "introduce policy");

    const blocked = await runCli(["check", "--base", baseSha], { cwd: root });
    expect(blocked.exitCode).toBe(EXIT_ERROR);
    expect(blocked.stderr).toMatch(/No \.axiomlet\.yml found/);

    const bootstrap = await runCli(["check", "--base", baseSha, "--policy-ref", "HEAD"], {
      cwd: root,
    });
    expect(bootstrap.exitCode).toBe(0);
  });

  it("candidate-tree edits to an in-repo --config file cannot weaken a --base check", async () => {
    const { root } = await createTempRepo();
    await writeRepoFile(root, "src/app.ts", "export const app = 1;\n");
    await writeRepoFile(root, "policy.yml", STRICT_POLICY);
    await writeRepoFile(root, ".axiomlet.yml", WEAK_POLICY);
    await commitAll(root, "base");
    const baseSha = (await gitMutate(root, ["rev-parse", "HEAD"])).trim();

    await writeRepoFile(root, "src/app.ts", 'import "lodash";\nexport const app = 2;\n');
    await writeRepoFile(root, "policy.yml", WEAK_POLICY);
    await commitAll(root, "weaken --config file and add forbidden import");

    const result = await runCli(
      ["check", "--base", baseSha, "--config", "policy.yml", "--format", "json"],
      { cwd: root },
    );
    expect(result.exitCode).toBe(1);
    const json = JSON.parse(result.stdout) as {
      findings: Array<{ ruleId: string }>;
    };
    expect(json.findings.some((f) => f.ruleId === "no-forbidden-imports")).toBe(true);
  });

  it("candidate-tree edits to an in-repo --config file cannot weaken a --staged check", async () => {
    const { root } = await createTempRepo();
    await writeRepoFile(root, "src/app.ts", "export const app = 1;\n");
    await writeRepoFile(root, "policy.yml", STRICT_POLICY);
    await writeRepoFile(root, ".axiomlet.yml", STRICT_POLICY);
    await commitAll(root, "base");

    await writeRepoFile(root, "src/app.ts", 'import "lodash";\nexport const app = 2;\n');
    await gitMutate(root, ["add", "src/app.ts"]);
    await writeRepoFile(root, "policy.yml", WEAK_POLICY);

    const result = await runCli(
      ["check", "--staged", "--config", "policy.yml", "--format", "json"],
      {
        cwd: root,
      },
    );
    expect(result.exitCode).toBe(1);
    const json = JSON.parse(result.stdout) as {
      findings: Array<{ ruleId: string }>;
    };
    expect(json.findings.some((f) => f.ruleId === "no-forbidden-imports")).toBe(true);
  });

  it("fails closed when an in-repo --config file is missing from the --base snapshot", async () => {
    const { root } = await createTempRepo();
    await writeRepoFile(root, "src/app.ts", "export const app = 1;\n");
    await writeRepoFile(root, ".axiomlet.yml", STRICT_POLICY);
    await commitAll(root, "base without policy.yml");
    const baseSha = (await gitMutate(root, ["rev-parse", "HEAD"])).trim();

    await writeRepoFile(root, "policy.yml", WEAK_POLICY);
    await writeRepoFile(root, "src/app.ts", 'import "lodash";\nexport const app = 2;\n');
    await commitAll(root, "introduce candidate --config file");

    const result = await runCli(["check", "--base", baseSha, "--config", "policy.yml"], {
      cwd: root,
    });
    expect(result.exitCode).toBe(EXIT_ERROR);
    expect(result.stderr).toMatch(/not found in the .* snapshot/);
  });

  it("working-tree --config still reads the named file from disk", async () => {
    const { root } = await createTempRepo();
    await writeRepoFile(root, "src/app.ts", "export const app = 1;\n");
    await writeRepoFile(root, ".axiomlet.yml", WEAK_POLICY);
    await writeRepoFile(root, "policy.yml", STRICT_POLICY);
    await commitAll(root, "base");

    await writeRepoFile(root, "src/app.ts", 'import "lodash";\nexport const app = 2;\n');
    await writeRepoFile(root, "policy.yml", WEAK_POLICY);
    const weakened = await runCli(["check", "--config", "policy.yml", "--format", "json"], {
      cwd: root,
    });
    expect(weakened.exitCode).toBe(0);

    await writeRepoFile(root, "policy.yml", STRICT_POLICY);
    const strict = await runCli(["check", "--config", "policy.yml", "--format", "json"], {
      cwd: root,
    });
    expect(strict.exitCode).toBe(1);
  });

  it("rejects an unknown --policy-ref", async () => {
    const { root, baseSha } = await seedStrictRepo();
    const result = await runCli(["check", "--base", baseSha, "--policy-ref", "no-such-ref"], {
      cwd: root,
    });
    expect(result.exitCode).toBe(EXIT_ERROR);
    expect(result.stderr).toMatch(/Unknown or invalid Git policy revision/);
  });
});
