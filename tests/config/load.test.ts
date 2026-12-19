import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { ConfigError, loadConfig } from "../../src/config/index.js";
import { createFileContentProvider } from "../../src/git/content.js";
import { commitAll, createTempRepo, gitMutate, writeRepoFile } from "../git/temp-repo.js";

async function tempDir(): Promise<string> {
  return mkdtemp(path.join(os.tmpdir(), "axiomlet-config-"));
}

describe("loadConfig", () => {
  it("loads, validates, and normalizes .axiomlet.yml", async () => {
    const dir = await tempDir();
    await writeFile(
      path.join(dir, ".axiomlet.yml"),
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

    const result = await loadConfig({ cwd: dir });
    expect(result.rootDir).toBe(dir);
    expect(result.config.version).toBe(1);
    expect(result.config.rules["protected-paths"]?.severity).toBe("warning");
  });

  it("reports helpful errors for missing and invalid YAML", async () => {
    const empty = await tempDir();
    await expect(loadConfig({ cwd: empty })).rejects.toBeInstanceOf(ConfigError);
    await expect(loadConfig({ cwd: empty })).rejects.toThrow(/No \.axiomlet\.yml/);

    const bad = await tempDir();
    await writeFile(path.join(bad, ".axiomlet.yml"), "version: [\n", "utf8");
    await expect(loadConfig({ cwd: bad })).rejects.toThrow(/Invalid YAML/);

    const invalid = await tempDir();
    await writeFile(path.join(invalid, ".axiomlet.yml"), "version: 1\nrules: []\n", "utf8");
    await expect(loadConfig({ cwd: invalid })).rejects.toThrow(/rules/);
  });

  it("discovers config in a parent directory", async () => {
    const root = await tempDir();
    await writeFile(path.join(root, ".axiomlet.yml"), "version: 1\nrules: {}\n", "utf8");
    const nested = path.join(root, "packages", "app");
    await mkdir(nested, { recursive: true });

    const result = await loadConfig({ cwd: nested });
    expect(result.rootDir).toBe(root);
  });

  it("loads staged config text instead of a weakened working-tree file", async () => {
    const { root } = await createTempRepo();
    await writeRepoFile(root, ".axiomlet.yml", "version: 1\nrules: {}\n");
    await commitAll(root, "base");

    await writeRepoFile(
      root,
      ".axiomlet.yml",
      [
        "version: 1",
        "rules:",
        "  protected-paths:",
        "    severity: error",
        "    options:",
        "      paths:",
        "        - src/generated/**",
        "",
      ].join("\n"),
    );
    await gitMutate(root, ["add", ".axiomlet.yml"]);
    // Unstaged: weaken policy on disk.
    await writeRepoFile(root, ".axiomlet.yml", "version: 1\nrules: {}\n");

    const staged = createFileContentProvider({
      repositoryRoot: root,
      changeSet: { staged: true },
    });
    const working = createFileContentProvider({
      repositoryRoot: root,
      changeSet: {},
    });

    const stagedConfig = await loadConfig({ cwd: root, rootDir: root, content: staged });
    expect(stagedConfig.config.rules["protected-paths"]?.severity).toBe("error");

    const workingConfig = await loadConfig({ cwd: root, rootDir: root, content: working });
    expect(workingConfig.config.rules["protected-paths"]).toBeUndefined();
  });

  it("loads an in-repo --config file from the staged snapshot instead of disk", async () => {
    const { root } = await createTempRepo();
    await writeRepoFile(root, "policy.yml", "version: 1\nrules: {}\n");
    await commitAll(root, "base");

    await writeRepoFile(
      root,
      "policy.yml",
      [
        "version: 1",
        "rules:",
        "  protected-paths:",
        "    severity: error",
        "    options:",
        "      paths:",
        "        - src/generated/**",
        "",
      ].join("\n"),
    );
    await gitMutate(root, ["add", "policy.yml"]);
    await writeRepoFile(root, "policy.yml", "version: 1\nrules: {}\n");

    const staged = createFileContentProvider({
      repositoryRoot: root,
      changeSet: { staged: true },
    });
    const loaded = await loadConfig({
      cwd: root,
      rootDir: root,
      configPath: "policy.yml",
      content: staged,
    });
    expect(loaded.config.rules["protected-paths"]?.severity).toBe("error");
  });
});
