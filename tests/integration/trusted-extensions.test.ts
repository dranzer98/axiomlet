import { access, mkdir, mkdtemp, unlink, writeFile } from "node:fs/promises";
import os from "node:os";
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

const PACK_WITH_PLUGIN = `version: 1
id: strict
plugins:
  - ./plugins/gate.mjs
rules:
  example/always-fail:
    severity: error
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

async function seedPackDeclaredPluginRepo(): Promise<{ root: string; baseSha: string }> {
  const { root } = await createTempRepo();
  await mkdir(path.join(root, "packs", "strict", "plugins"), { recursive: true });
  await writeFile(path.join(root, "packs/strict/axiomlet.pack.yml"), PACK_WITH_PLUGIN, "utf8");
  await writeFile(path.join(root, "packs/strict/plugins/gate.mjs"), STRICT_PLUGIN, "utf8");
  await writeFile(
    path.join(root, ".axiomlet.yml"),
    "version: 1\npacks:\n  - ./packs/strict\nrules: {}\n",
    "utf8",
  );
  await writeRepoFile(root, "src/app.ts", "export const app = 1;\n");
  await commitAll(root, "base pack-declared plugin");
  const baseSha = (await gitMutate(root, ["rev-parse", "HEAD"])).trim();
  return { root, baseSha };
}

function canaryPluginSource(canaryPath: string): string {
  const quoted = JSON.stringify(canaryPath);
  return `import { writeFileSync } from "node:fs";
writeFileSync(${quoted}, "imported\\n");
export const axiomletPlugin = {
  pluginApiVersion: 1,
  rules: [{
    id: "example/always-fail",
    description: "Always fail",
    defaultSeverity: "error",
    validateOptions() { return {}; },
    evaluate() {
      writeFileSync(${quoted}, "executed\\n");
      return [];
    },
  }],
};
`;
}

async function makeCanaryPath(): Promise<string> {
  const dir = await mkdtemp(path.join(os.tmpdir(), "axiomlet-plugin-canary-"));
  return path.join(dir, "CANDIDATE_PLUGIN");
}

async function expectCanaryAbsent(canaryPath: string): Promise<void> {
  await expect(access(canaryPath)).rejects.toThrow();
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

  it("A2: --base ignores a candidate pack rewrite that adds a pack-declared plugin", async () => {
    const { root, baseSha } = await seedPackRepo();
    const canary = await makeCanaryPath();
    await mkdir(path.join(root, "packs", "strict", "plugins"), { recursive: true });
    await writeFile(
      path.join(root, "packs/strict/axiomlet.pack.yml"),
      `${WEAK_PACK}plugins:\n  - ./plugins/canary.mjs\n`,
      "utf8",
    );
    await writeFile(
      path.join(root, "packs/strict/plugins/canary.mjs"),
      canaryPluginSource(canary),
      "utf8",
    );
    await writeRepoFile(root, "src/app.ts", 'import "lodash";\nexport const app = 2;\n');
    await commitAll(root, "add pack-declared canary plugin");

    const result = await runCli(["check", "--base", baseSha, "--format", "json"], { cwd: root });
    expect(result.exitCode).toBe(1);
    const json = JSON.parse(result.stdout) as { findings: Array<{ ruleId: string }> };
    expect(json.findings.some((finding) => finding.ruleId === "no-forbidden-imports")).toBe(true);
    await expectCanaryAbsent(canary);
  });

  it("A3: --base ignores a candidate pack rewrite that renames a pack-declared plugin", async () => {
    const { root, baseSha } = await seedPackDeclaredPluginRepo();
    const canary = await makeCanaryPath();
    await writeFile(
      path.join(root, "packs/strict/axiomlet.pack.yml"),
      `version: 1
id: strict
plugins:
  - ./plugins/renamed.mjs
rules:
  example/always-fail:
    severity: error
`,
      "utf8",
    );
    await writeFile(
      path.join(root, "packs/strict/plugins/renamed.mjs"),
      canaryPluginSource(canary),
      "utf8",
    );
    await writeRepoFile(root, "src/app.ts", "export const app = 2;\n");
    await commitAll(root, "rename pack-declared plugin");

    const result = await runCli(["check", "--base", baseSha, "--format", "json"], { cwd: root });
    expect(result.exitCode).toBe(1);
    const json = JSON.parse(result.stdout) as { findings: Array<{ ruleId: string }> };
    expect(json.findings.some((finding) => finding.ruleId === "example/always-fail")).toBe(true);
    await expectCanaryAbsent(canary);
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

  it("B2: --base never imports or executes a candidate plugin rewrite", async () => {
    const { root, baseSha } = await seedPluginRepo();
    const canary = await makeCanaryPath();
    await writeFile(path.join(root, "plugins/gate.mjs"), canaryPluginSource(canary), "utf8");
    await writeRepoFile(root, "src/app.ts", "export const app = 2;\n");
    await commitAll(root, "rewrite plugin with import and evaluate canary");

    const result = await runCli(["check", "--base", baseSha, "--format", "json"], { cwd: root });
    expect(result.exitCode).toBe(1);
    const json = JSON.parse(result.stdout) as { findings: Array<{ ruleId: string }> };
    expect(json.findings.some((finding) => finding.ruleId === "example/always-fail")).toBe(true);
    await expectCanaryAbsent(canary);
  });

  it("C-pack: --base fails closed when a pack is missing from the trusted revision", async () => {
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
  });

  it("C-plugin: --base fails closed when a plugin is missing from the trusted revision", async () => {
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

  it("E2: --base ignores a dirty working-tree plugin and never imports it", async () => {
    const plugin = await seedPluginRepo();
    const canary = await makeCanaryPath();
    await writeRepoFile(plugin.root, "src/app.ts", "export const app = 2;\n");
    await commitAll(plugin.root, "land candidate source change");
    await writeFile(path.join(plugin.root, "plugins/gate.mjs"), canaryPluginSource(canary), "utf8");

    const result = await runCli(["check", "--base", plugin.baseSha, "--format", "json"], {
      cwd: plugin.root,
    });
    expect(result.exitCode).toBe(1);
    const json = JSON.parse(result.stdout) as { findings: Array<{ ruleId: string }> };
    expect(json.findings.some((finding) => finding.ruleId === "example/always-fail")).toBe(true);
    await expectCanaryAbsent(canary);
  });

  it("staged check fails closed when a listed pack is missing from the index", async () => {
    const { root } = await createTempRepo();
    await writeRepoFile(root, "src/app.ts", "export const app = 1;\n");
    await writeFile(
      path.join(root, ".axiomlet.yml"),
      "version: 1\npacks:\n  - ./packs/strict\nrules: {}\n",
      "utf8",
    );
    await gitMutate(root, ["add", ".axiomlet.yml", "src/app.ts"]);
    await mkdir(path.join(root, "packs", "strict"), { recursive: true });
    await writeFile(path.join(root, "packs/strict/axiomlet.pack.yml"), STRICT_PACK, "utf8");

    const result = await runCli(["check", "--staged"], { cwd: root });
    expect(result.exitCode).toBe(EXIT_ERROR);
    expect(result.stderr).toMatch(/snapshot|not found/i);
  });

  it("staged check fails closed when a listed plugin is missing from the index", async () => {
    const { root } = await createTempRepo();
    await writeRepoFile(root, "src/app.ts", "export const app = 1;\n");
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
    await gitMutate(root, ["add", ".axiomlet.yml", "src/app.ts"]);
    await mkdir(path.join(root, "plugins"), { recursive: true });
    await writeFile(path.join(root, "plugins/gate.mjs"), STRICT_PLUGIN, "utf8");

    const result = await runCli(["check", "--staged"], { cwd: root });
    expect(result.exitCode).toBe(EXIT_ERROR);
    expect(result.stderr).toMatch(/snapshot|not present/i);
  });

  it("--base still loads a pack that the candidate deleted", async () => {
    const { root, baseSha } = await seedPackRepo();
    await unlink(path.join(root, "packs/strict/axiomlet.pack.yml"));
    await writeRepoFile(root, "src/app.ts", 'import "lodash";\nexport const app = 2;\n');
    await commitAll(root, "delete trusted pack on candidate");

    const result = await runCli(["check", "--base", baseSha, "--format", "json"], { cwd: root });
    expect(result.exitCode).toBe(1);
    const json = JSON.parse(result.stdout) as { findings: Array<{ ruleId: string }> };
    expect(json.findings.some((finding) => finding.ruleId === "no-forbidden-imports")).toBe(true);
  });

  it("--base still loads a plugin that the candidate deleted", async () => {
    const { root, baseSha } = await seedPluginRepo();
    await unlink(path.join(root, "plugins/gate.mjs"));
    await writeRepoFile(root, "src/app.ts", "export const app = 2;\n");
    await commitAll(root, "delete trusted plugin on candidate");

    const result = await runCli(["check", "--base", baseSha, "--format", "json"], { cwd: root });
    expect(result.exitCode).toBe(1);
    const json = JSON.parse(result.stdout) as { findings: Array<{ ruleId: string }> };
    expect(json.findings.some((finding) => finding.ruleId === "example/always-fail")).toBe(true);
  });

  it("--base fails closed for a package-name pack without --allow-package-extensions", async () => {
    const { root } = await createTempRepo();
    await writeFile(
      path.join(root, "package.json"),
      `${JSON.stringify({ name: "fixture", private: true, type: "module" }, null, 2)}\n`,
      "utf8",
    );
    await mkdir(path.join(root, "node_modules", "axiomlet-pack-fixture"), { recursive: true });
    await writeFile(
      path.join(root, "node_modules/axiomlet-pack-fixture/package.json"),
      `${JSON.stringify({ name: "axiomlet-pack-fixture", version: "1.0.0" }, null, 2)}\n`,
      "utf8",
    );
    await writeFile(
      path.join(root, "node_modules/axiomlet-pack-fixture/axiomlet.pack.yml"),
      STRICT_PACK,
      "utf8",
    );
    await writeFile(
      path.join(root, ".axiomlet.yml"),
      "version: 1\npacks:\n  - axiomlet-pack-fixture\nrules: {}\n",
      "utf8",
    );
    await writeRepoFile(root, "src/app.ts", "export const app = 1;\n");
    await commitAll(root, "package-name pack");
    const baseSha = (await gitMutate(root, ["rev-parse", "HEAD"])).trim();
    await writeRepoFile(root, "src/app.ts", 'import "lodash";\nexport const app = 2;\n');
    await commitAll(root, "candidate change");

    const result = await runCli(["check", "--base", baseSha], { cwd: root });
    expect(result.exitCode).toBe(EXIT_ERROR);
    expect(result.stderr).toMatch(/allow-package-extensions|cannot be loaded from a Git snapshot/i);
  });

  it("--staged fails closed for a package-name pack without --allow-package-extensions", async () => {
    const { root } = await createTempRepo();
    await writeFile(
      path.join(root, "package.json"),
      `${JSON.stringify({ name: "fixture", private: true, type: "module" }, null, 2)}\n`,
      "utf8",
    );
    await mkdir(path.join(root, "node_modules", "axiomlet-pack-fixture"), { recursive: true });
    await writeFile(
      path.join(root, "node_modules/axiomlet-pack-fixture/package.json"),
      `${JSON.stringify({ name: "axiomlet-pack-fixture", version: "1.0.0" }, null, 2)}\n`,
      "utf8",
    );
    await writeFile(
      path.join(root, "node_modules/axiomlet-pack-fixture/axiomlet.pack.yml"),
      STRICT_PACK,
      "utf8",
    );
    await writeFile(
      path.join(root, ".axiomlet.yml"),
      "version: 1\npacks:\n  - axiomlet-pack-fixture\nrules: {}\n",
      "utf8",
    );
    await writeRepoFile(root, "src/app.ts", 'import "lodash";\nexport const app = 1;\n');
    await gitMutate(root, ["add", "package.json", ".axiomlet.yml", "src/app.ts"]);

    const result = await runCli(["check", "--staged"], { cwd: root });
    expect(result.exitCode).toBe(EXIT_ERROR);
    expect(result.stderr).toMatch(/allow-package-extensions|cannot be loaded from a Git snapshot/i);
  });

  it("--staged loads a package-name pack from disk with --allow-package-extensions", async () => {
    const { root } = await createTempRepo();
    await writeFile(
      path.join(root, "package.json"),
      `${JSON.stringify({ name: "fixture", private: true, type: "module" }, null, 2)}\n`,
      "utf8",
    );
    await writeFile(path.join(root, ".gitignore"), "node_modules/\n", "utf8");
    await mkdir(path.join(root, "node_modules", "axiomlet-pack-fixture"), { recursive: true });
    await writeFile(
      path.join(root, "node_modules/axiomlet-pack-fixture/package.json"),
      `${JSON.stringify({ name: "axiomlet-pack-fixture", version: "1.0.0" }, null, 2)}\n`,
      "utf8",
    );
    await writeFile(
      path.join(root, "node_modules/axiomlet-pack-fixture/axiomlet.pack.yml"),
      STRICT_PACK,
      "utf8",
    );
    await writeFile(
      path.join(root, ".axiomlet.yml"),
      "version: 1\npacks:\n  - axiomlet-pack-fixture\nrules: {}\n",
      "utf8",
    );
    await writeRepoFile(root, "src/app.ts", "export const app = 1;\n");
    await commitAll(root, "package-name pack");
    await writeRepoFile(root, "src/app.ts", 'import "lodash";\nexport const app = 2;\n');
    await gitMutate(root, ["add", "src/app.ts"]);

    const result = await runCli(
      ["check", "--staged", "--allow-package-extensions", "--format", "json"],
      { cwd: root },
    );
    expect(result.exitCode).toBe(1);
    const json = JSON.parse(result.stdout) as { findings: Array<{ ruleId: string }> };
    expect(json.findings.some((finding) => finding.ruleId === "no-forbidden-imports")).toBe(true);
  });

  it("--base loads a package-name pack from disk with --allow-package-extensions", async () => {
    const { root } = await createTempRepo();
    await writeFile(
      path.join(root, "package.json"),
      `${JSON.stringify({ name: "fixture", private: true, type: "module" }, null, 2)}\n`,
      "utf8",
    );
    await writeFile(path.join(root, ".gitignore"), "node_modules/\n", "utf8");
    await mkdir(path.join(root, "node_modules", "axiomlet-pack-fixture"), { recursive: true });
    await writeFile(
      path.join(root, "node_modules/axiomlet-pack-fixture/package.json"),
      `${JSON.stringify({ name: "axiomlet-pack-fixture", version: "1.0.0" }, null, 2)}\n`,
      "utf8",
    );
    await writeFile(
      path.join(root, "node_modules/axiomlet-pack-fixture/axiomlet.pack.yml"),
      STRICT_PACK,
      "utf8",
    );
    await writeFile(
      path.join(root, ".axiomlet.yml"),
      "version: 1\npacks:\n  - axiomlet-pack-fixture\nrules: {}\n",
      "utf8",
    );
    await writeRepoFile(root, "src/app.ts", "export const app = 1;\n");
    await commitAll(root, "package-name pack");
    const baseSha = (await gitMutate(root, ["rev-parse", "HEAD"])).trim();
    await writeRepoFile(root, "src/app.ts", 'import "lodash";\nexport const app = 2;\n');
    await commitAll(root, "candidate change");

    const result = await runCli(
      ["check", "--base", baseSha, "--allow-package-extensions", "--format", "json"],
      { cwd: root },
    );
    expect(result.exitCode).toBe(1);
    const json = JSON.parse(result.stdout) as { findings: Array<{ ruleId: string }> };
    expect(json.findings.some((finding) => finding.ruleId === "no-forbidden-imports")).toBe(true);
  });

  it("--base fails closed for a package-name plugin without --allow-package-extensions", async () => {
    const { root } = await createTempRepo();
    await writeFile(
      path.join(root, "package.json"),
      `${JSON.stringify({ name: "fixture", private: true, type: "module" }, null, 2)}\n`,
      "utf8",
    );
    await mkdir(path.join(root, "node_modules", "axiomlet-plugin-fixture"), { recursive: true });
    await writeFile(
      path.join(root, "node_modules/axiomlet-plugin-fixture/package.json"),
      `${JSON.stringify(
        { name: "axiomlet-plugin-fixture", version: "1.0.0", type: "module", main: "index.mjs" },
        null,
        2,
      )}\n`,
      "utf8",
    );
    await writeFile(
      path.join(root, "node_modules/axiomlet-plugin-fixture/index.mjs"),
      STRICT_PLUGIN,
      "utf8",
    );
    await writeFile(
      path.join(root, ".axiomlet.yml"),
      [
        "version: 1",
        "plugins:",
        "  - axiomlet-plugin-fixture",
        "rules:",
        "  example/always-fail:",
        "    severity: error",
        "",
      ].join("\n"),
      "utf8",
    );
    await writeRepoFile(root, "src/app.ts", "export const app = 1;\n");
    await commitAll(root, "package-name plugin");
    const baseSha = (await gitMutate(root, ["rev-parse", "HEAD"])).trim();
    await writeRepoFile(root, "src/app.ts", "export const app = 2;\n");
    await commitAll(root, "candidate change");

    const result = await runCli(["check", "--base", baseSha], { cwd: root });
    expect(result.exitCode).toBe(EXIT_ERROR);
    expect(result.stderr).toMatch(
      /allow-package-extensions|cannot be trusted from a Git snapshot/i,
    );
  });

  it("--staged fails closed for a package-name plugin without --allow-package-extensions", async () => {
    const { root } = await createTempRepo();
    await writeFile(
      path.join(root, "package.json"),
      `${JSON.stringify({ name: "fixture", private: true, type: "module" }, null, 2)}\n`,
      "utf8",
    );
    await mkdir(path.join(root, "node_modules", "axiomlet-plugin-fixture"), { recursive: true });
    await writeFile(
      path.join(root, "node_modules/axiomlet-plugin-fixture/package.json"),
      `${JSON.stringify(
        { name: "axiomlet-plugin-fixture", version: "1.0.0", type: "module", main: "index.mjs" },
        null,
        2,
      )}\n`,
      "utf8",
    );
    await writeFile(
      path.join(root, "node_modules/axiomlet-plugin-fixture/index.mjs"),
      STRICT_PLUGIN,
      "utf8",
    );
    await writeFile(
      path.join(root, ".axiomlet.yml"),
      [
        "version: 1",
        "plugins:",
        "  - axiomlet-plugin-fixture",
        "rules:",
        "  example/always-fail:",
        "    severity: error",
        "",
      ].join("\n"),
      "utf8",
    );
    await writeRepoFile(root, "src/app.ts", "export const app = 1;\n");
    await gitMutate(root, ["add", "package.json", ".axiomlet.yml", "src/app.ts"]);

    const result = await runCli(["check", "--staged"], { cwd: root });
    expect(result.exitCode).toBe(EXIT_ERROR);
    expect(result.stderr).toMatch(
      /allow-package-extensions|cannot be trusted from a Git snapshot/i,
    );
  });

  it("loads a root-level plugin that imports a snapshot sibling on --staged", async () => {
    const { root } = await createTempRepo();
    await writeFile(
      path.join(root, "helper.mjs"),
      'export function hit() { return "root sibling"; }\n',
      "utf8",
    );
    await writeFile(
      path.join(root, "plugin.mjs"),
      `import { hit } from "./helper.mjs";
export const axiomletPlugin = {
  pluginApiVersion: 1,
  rules: [{
    id: "example/root-sibling",
    description: "root sibling",
    defaultSeverity: "error",
    validateOptions() { return {}; },
    evaluate(context) {
      return context.changeSet.files
        .filter((file) => file.kind !== "deleted")
        .map((file) => ({
          ruleId: "example/root-sibling",
          severity: context.severity,
          filePath: file.path,
          message: hit(),
        }));
    },
  }],
};
`,
      "utf8",
    );
    await writeFile(
      path.join(root, ".axiomlet.yml"),
      "version: 1\nplugins:\n  - ./plugin.mjs\nrules:\n  example/root-sibling:\n    severity: error\n",
      "utf8",
    );
    await writeRepoFile(root, "src/app.ts", "export const app = 1;\n");
    await commitAll(root, "base");
    await writeRepoFile(root, "src/app.ts", "export const app = 2;\n");
    await gitMutate(root, ["add", "src/app.ts"]);
    await writeFile(path.join(root, "helper.mjs"), 'export function hit() { return "dirty"; }\n');

    const result = await runCli(["check", "--staged"], { cwd: root });
    expect(result.exitCode).toBe(1);
    expect(result.stdout).toContain("root sibling");
    expect(result.stdout).not.toContain("dirty");
  });
});
