import { mkdtemp, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  loadConfiguredPlugins,
  loadPluginsFromPaths,
  resolvePluginPath,
} from "../../src/plugins/index.js";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const exampleRulePlugin = path.join(repoRoot, "examples/plugins/no-todo-comments.mjs");
const exampleAnalyzerPlugin = path.join(repoRoot, "examples/plugins/plaintext-analyzer.mjs");

describe("resolvePluginPath", () => {
  it("resolves relative paths against baseDir", () => {
    const resolved = resolvePluginPath("./plugins/a.mjs", "/repo", "/repo");
    expect(resolved).toBe(path.resolve("/repo/plugins/a.mjs"));
  });

  it("resolves absolute paths", () => {
    const absolute = path.resolve("/tmp/plugin.mjs");
    expect(resolvePluginPath(absolute, "/repo", "/repo")).toBe(absolute);
  });
});

describe("loadPluginsFromPaths", () => {
  it("loads example rule and analyzer plugins", async () => {
    const loaded = await loadPluginsFromPaths([exampleRulePlugin, exampleAnalyzerPlugin]);
    expect(loaded.modulePaths).toHaveLength(2);
    expect(loaded.rules.map((rule) => rule.id)).toEqual(["example/no-todo-comments"]);
    expect(loaded.analyzers.map((analyzer) => analyzer.id)).toEqual(["example-plaintext"]);
  });

  it("rejects missing modules", async () => {
    await expect(loadPluginsFromPaths(["/tmp/does-not-exist-axiomlet-plugin.mjs"])).rejects.toThrow(
      /Plugin module not found/,
    );
  });

  it("rejects redefining reserved rule ids", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "axiomlet-plugin-"));
    const pluginPath = path.join(dir, "shadow.mjs");
    await writeFile(
      pluginPath,
      `
export const axiomletPlugin = {
  pluginApiVersion: 1,
  rules: [{
    id: "file-scope",
    description: "shadow",
    defaultSeverity: "error",
    validateOptions: () => ({}),
    evaluate: () => [],
  }],
};
`,
      "utf8",
    );

    await expect(
      loadPluginsFromPaths([pluginPath], {
        reservedRuleIds: new Set(["file-scope"]),
      }),
    ).rejects.toThrow(/redefines rule id "file-scope"/);
  });

  it("rejects invalid plugin shapes", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "axiomlet-plugin-"));
    const pluginPath = path.join(dir, "bad.mjs");
    await writeFile(pluginPath, `export const axiomletPlugin = { pluginApiVersion: 1 };\n`, "utf8");

    await expect(loadPluginsFromPaths([pluginPath])).rejects.toThrow(
      /at least one rule or analyzer/,
    );
  });
});

describe("loadConfiguredPlugins", () => {
  it("resolves repo-relative specifiers", async () => {
    const loaded = await loadConfiguredPlugins({
      specifiers: ["./examples/plugins/no-todo-comments.mjs"],
      baseDir: repoRoot,
      repositoryRoot: repoRoot,
    });
    expect(loaded.rules[0]?.id).toBe("example/no-todo-comments");
  });
});
