import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { ConfigError } from "../../src/config/errors.js";
import { applyConfiguredPacks } from "../../src/packs/apply.js";
import { loadPack } from "../../src/packs/load.js";
import { resolvePackPath } from "../../src/packs/resolve.js";

async function tempRoot(): Promise<string> {
  return mkdtemp(path.join(os.tmpdir(), "axiomlet-packs-"));
}

describe("policy packs", () => {
  it("loads a directory pack and merges under repo config", async () => {
    const root = await tempRoot();
    const packDir = path.join(root, "packs", "baseline");
    await mkdir(packDir, { recursive: true });
    await writeFile(
      path.join(packDir, "axiomlet.pack.yml"),
      [
        "version: 1",
        "id: baseline",
        "description: Shared defaults",
        "rules:",
        "  protected-paths:",
        "    severity: warning",
        "    options:",
        "      paths:",
        "        - src/generated/**",
        "  no-forbidden-imports:",
        "    severity: error",
        "    options:",
        "      forbidden:",
        "        - lodash",
        "",
      ].join("\n"),
      "utf8",
    );

    const pack = await loadPack("./packs/baseline", {
      baseDir: root,
      repositoryRoot: root,
    });
    expect(pack.id).toBe("baseline");
    expect(pack.config.rules["protected-paths"]?.severity).toBe("warning");

    const applied = await applyConfiguredPacks(
      {
        version: 1,
        rules: {
          "no-forbidden-imports": {
            severity: "warning",
            options: { forbidden: ["underscore"] },
          },
        },
        include: [],
        exclude: [],
        languages: {},
        suppressions: [],
        baseline: "",
        plugins: [],
        packs: ["./packs/baseline"],
        conditionals: [],
        profiles: {},
      },
      { baseDir: root, repositoryRoot: root },
    );

    expect(applied.packCount).toBe(1);
    expect(applied.config.rules["protected-paths"]?.severity).toBe("warning");
    // Repo overlays pack for the same rule id.
    expect(applied.config.rules["no-forbidden-imports"]?.severity).toBe("warning");
    expect(applied.config.rules["no-forbidden-imports"]?.options).toEqual({
      forbidden: ["underscore"],
    });
  });

  it("rejects missing packs and remote URLs", async () => {
    const root = await tempRoot();
    await expect(resolvePackPath("./missing-pack", root, root)).rejects.toBeInstanceOf(ConfigError);

    await expect(resolvePackPath("https://example.com/pack.yml", root, root)).rejects.toThrow(
      /local filesystem only/,
    );
  });

  it("rejects relative pack paths that escape the repository", async () => {
    const root = await tempRoot();
    await expect(resolvePackPath("./../outside.pack.yml", root, root)).rejects.toThrow(
      /escapes the repository/,
    );
  });

  it("rejects nested packs inside a pack file", async () => {
    const root = await tempRoot();
    const packFile = path.join(root, "bad.pack.yml");
    await writeFile(
      packFile,
      ["version: 1", "id: bad", "packs:", "  - ./other", "rules: {}", ""].join("\n"),
      "utf8",
    );

    await expect(
      loadPack("./bad.pack.yml", { baseDir: root, repositoryRoot: root }),
    ).rejects.toThrow(/cannot declare nested "packs"/);
  });
});
