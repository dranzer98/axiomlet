import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { mergeConfigLayers } from "../../src/config/merge.js";
import { loadConfigLayersForFile, nearestConfigKey } from "../../src/config/resolve-layers.js";

async function tempRepo(): Promise<string> {
  return mkdtemp(path.join(os.tmpdir(), "axiomlet-layers-"));
}

describe("loadConfigLayersForFile", () => {
  it("loads root and nested layers root-first", async () => {
    const root = await tempRepo();
    await writeFile(
      path.join(root, ".axiomlet.yml"),
      [
        "version: 1",
        "rules:",
        "  protected-paths:",
        "    severity: warning",
        "    options:",
        "      paths:",
        "        - '**/generated/**'",
        "",
      ].join("\n"),
      "utf8",
    );
    const appDir = path.join(root, "packages", "app");
    await mkdir(appDir, { recursive: true });
    await writeFile(
      path.join(appDir, ".axiomlet.yml"),
      [
        "version: 1",
        "rules:",
        "  no-forbidden-imports:",
        "    severity: error",
        "    options:",
        "      forbidden:",
        "        - lodash",
        "  protected-paths: false",
        "",
      ].join("\n"),
      "utf8",
    );
    await mkdir(path.join(appDir, "src"), { recursive: true });
    await writeFile(path.join(appDir, "src", "main.ts"), "export {};\n", "utf8");

    const layers = await loadConfigLayersForFile(root, "packages/app/src/main.ts");
    expect(layers.map((layer) => layer.relativeDirectory)).toEqual(["", "packages/app"]);
    expect(nearestConfigKey(layers)).toBe("packages/app");

    const effective = mergeConfigLayers(layers);
    expect(effective.rules["protected-paths"]).toBeUndefined();
    expect(effective.rules["no-forbidden-imports"]).toBeDefined();
  });
});
