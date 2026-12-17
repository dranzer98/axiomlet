import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { ConfigError, loadConfig } from "../../src/config/index.js";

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
});
