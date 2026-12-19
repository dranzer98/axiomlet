import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { EXIT_ERROR } from "../../src/cli/exit-codes.js";
import { runCli } from "../../src/cli/index.js";
import { commitAll, createTempRepo, gitMutate, writeRepoFile } from "../git/temp-repo.js";

const STRICT_PACK = `version: 1
id: strict
rules:
  no-forbidden-imports:
    severity: error
    options:
      forbidden:
        - lodash
`;

const WEAK_PACK = `version: 1
id: strict
rules: {}
`;

const STRICT_PLUGIN = `export const axiomletPlugin = {
  pluginApiVersion: 1,
  rules: [{
    id: "example/always-fail",
    description: "Always fail",
    defaultSeverity: "error",
    validateOptions() { return {}; },
    evaluate(context) {
      return context.changeSet.files
        .filter((file) => file.kind !== "deleted")
        .map((file) => ({
          ruleId: "example/always-fail",
          severity: context.severity,
          filePath: file.path,
          message: "plugin still enforced",
        }));
    },
  }],
};
`;

const WEAK_PLUGIN = `export const axiomletPlugin = {
  pluginApiVersion: 1,
  rules: [{
    id: "example/always-fail",
    description: "Always fail",
    defaultSeverity: "error",
    validateOptions() { return {}; },
    evaluate() { return []; },
  }],
};
`;

async function seedPackRepo(): Promise<{ root: string; baseSha: string }> {
  const { root } = await createTempRepo();
  await mkdir(path.join(root, "packs", "strict"), { recursive: true });
  await writeFile(path.join(root, "packs/strict/axiomlet.pack.yml"), STRICT_PACK, "utf8");
  await writeFile(
    path.join(root, ".axiomlet.yml"),
    "version: 1\npacks:\n  - ./packs/strict\nrules: {}\n",
    "utf8",
  );
  await writeRepoFile(root, "src/app.ts", "export const app = 1;\n");
  await commitAll(root, "base pack");
  const baseSha = (await gitMutate(root, ["rev-parse", "HEAD"])).trim();
  return { root, baseSha };
}

async function seedPluginRepo(): Promise<{ root: string; baseSha: string }> {
  const { root } = await createTempRepo();
  await mkdir(path.join(root, "plugins"), { recursive: true });
  await writeFile(path.join(root, "plugins/gate.mjs"), STRICT_PLUGIN, "utf8");
  await writeFile(
    path.join(root, ".axiomlet.yml"),
    [
      "version: 1",
      "plugins:",
      "  - ./plugins/gate.mjs",
      "rules:",
      "  example/always-fail:",
      "    severity: error",
      "",
    ].join("\n"),
    "utf8",
  );
  await writeRepoFile(root, "src/app.ts", "export const app = 1;\n");
  await commitAll(root, "base plugin");
  const baseSha = (await gitMutate(root, ["rev-parse", "HEAD"])).trim();
  return { root, baseSha };
}

describe("trusted pack and plugin integrity", () => {
  it("A: --base still enforces a pack that the PR weakened on disk", async () => {
    const { root, baseSha } = await seedPackRepo();
    await writeFile(path.join(root, "packs/strict/axiomlet.pack.yml"), WEAK_PACK, "utf8");
    await writeRepoFile(root, "src/app.ts", 'import "lodash";\nexport const app = 2;\n');
    await commitAll(root, "weaken pack");

    const result = await runCli(["check", "--base", baseSha, "--format", "json"], { cwd: root });
    expect(result.exitCode).toBe(1);
    const json = JSON.parse(result.stdout) as { findings: Array<{ ruleId: string }> };
    expect(json.findings.some((finding) => finding.ruleId === "no-forbidden-imports")).toBe(true);
  });

  it("B: --base executes the trusted plugin, not the PR rewrite", async () => {
    const { root, baseSha } = await seedPluginRepo();
    await writeFile(path.join(root, "plugins/gate.mjs"), WEAK_PLUGIN, "utf8");
    await writeRepoFile(root, "src/app.ts", "export const app = 2;\n");
    await commitAll(root, "weaken plugin");

    const result = await runCli(["check", "--base", baseSha, "--format", "json"], { cwd: root });
    expect(result.exitCode).toBe(1);
    const json = JSON.parse(result.stdout) as { findings: Array<{ ruleId: string }> };
    expect(json.findings.some((finding) => finding.ruleId === "example/always-fail")).toBe(true);
  });

  it("C: --base fails closed when a pack or plugin is missing from the trusted revision", async () => {
    const { root } = await createTempRepo();
    await writeRepoFile(root, "src/app.ts", "export const app = 1;\n");
    await writeFile(
      path.join(root, ".axiomlet.yml"),
      "version: 1\npacks:\n  - ./packs/strict\nrules: {}\n",
      "utf8",
    );
    await commitAll(root, "policy lists pack that is not on the trusted revision");
    const baseSha = (await gitMutate(root, ["rev-parse", "HEAD"])).trim();

    await mkdir(path.join(root, "packs", "strict"), { recursive: true });
    await writeFile(path.join(root, "packs/strict/axiomlet.pack.yml"), STRICT_PACK, "utf8");
    await commitAll(root, "introduce pack on candidate only");

    const missingPack = await runCli(["check", "--base", baseSha], { cwd: root });
    expect(missingPack.exitCode).toBe(EXIT_ERROR);
    expect(missingPack.stderr).toMatch(/snapshot|not found/i);

    const pluginRepo = await createTempRepo();
    await writeRepoFile(pluginRepo.root, "src/app.ts", "export const app = 1;\n");
    await writeFile(
      path.join(pluginRepo.root, ".axiomlet.yml"),
      [
        "version: 1",
        "plugins:",
        "  - ./plugins/gate.mjs",
        "rules:",
        "  example/always-fail:",
        "    severity: error",
        "",
      ].join("\n"),
      "utf8",
    );
    await commitAll(pluginRepo.root, "policy lists plugin that is not on the trusted revision");
    const pluginBase = (await gitMutate(pluginRepo.root, ["rev-parse", "HEAD"])).trim();
    await mkdir(path.join(pluginRepo.root, "plugins"), { recursive: true });
    await writeFile(path.join(pluginRepo.root, "plugins/gate.mjs"), STRICT_PLUGIN, "utf8");
    await commitAll(pluginRepo.root, "introduce plugin on candidate only");
    const missingPlugin = await runCli(["check", "--base", pluginBase], { cwd: pluginRepo.root });
    expect(missingPlugin.exitCode).toBe(EXIT_ERROR);
    expect(missingPlugin.stderr).toMatch(/snapshot|not present/i);
  });

  it("D: ordinary working-tree checks still load local packs and plugins", async () => {
    const pack = await seedPackRepo();
    await writeFile(path.join(pack.root, "packs/strict/axiomlet.pack.yml"), WEAK_PACK, "utf8");
    await writeRepoFile(pack.root, "src/app.ts", 'import "lodash";\nexport const app = 2;\n');
    const workingPack = await runCli(["check", "--format", "json"], { cwd: pack.root });
    expect(workingPack.exitCode).toBe(0);

    const plugin = await seedPluginRepo();
    await writeFile(path.join(plugin.root, "plugins/gate.mjs"), WEAK_PLUGIN, "utf8");
    await writeRepoFile(plugin.root, "src/app.ts", "export const app = 2;\n");
    const workingPlugin = await runCli(["check", "--format", "json"], { cwd: plugin.root });
    expect(workingPlugin.exitCode).toBe(0);
  });

  it("E: staged and base snapshots ignore dirty working-tree pack and plugin files", async () => {
    const pack = await seedPackRepo();
    await writeRepoFile(pack.root, "src/app.ts", 'import "lodash";\nexport const app = 2;\n');
    await gitMutate(pack.root, ["add", "src/app.ts"]);
    await writeFile(path.join(pack.root, "packs/strict/axiomlet.pack.yml"), WEAK_PACK, "utf8");

    const stagedPack = await runCli(["check", "--staged", "--format", "json"], { cwd: pack.root });
    expect(stagedPack.exitCode).toBe(1);

    await gitMutate(pack.root, ["checkout", "--", "packs/strict/axiomlet.pack.yml"]);
    await commitAll(pack.root, "land forbidden import");
    await writeFile(path.join(pack.root, "packs/strict/axiomlet.pack.yml"), WEAK_PACK, "utf8");
    const basePack = await runCli(["check", "--base", pack.baseSha, "--format", "json"], {
      cwd: pack.root,
    });
    expect(basePack.exitCode).toBe(1);

    const plugin = await seedPluginRepo();
    await writeRepoFile(plugin.root, "src/app.ts", "export const app = 2;\n");
    await gitMutate(plugin.root, ["add", "src/app.ts"]);
    await writeFile(path.join(plugin.root, "plugins/gate.mjs"), WEAK_PLUGIN, "utf8");
    const stagedPlugin = await runCli(["check", "--staged", "--format", "json"], {
      cwd: plugin.root,
    });
    expect(stagedPlugin.exitCode).toBe(1);
  });
});
