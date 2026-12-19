import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  blankRustTrivia,
  expandUseTree,
  loadCargoMetadata,
  resolveWithCargoMetadata,
  rustModCandidates,
  RustAnalyzer,
  rustAnalyzer,
} from "../../src/analyzers/rust/index.js";
import type { CargoMetadataRunner } from "../../src/analyzers/rust/index.js";
import { createFileContentProvider } from "../../src/git/content.js";

const fixturesRoot = path.join(path.dirname(fileURLToPath(import.meta.url)), "fixtures");
const rustRoot = path.join(fixturesRoot, "rust");
const workspaceRoot = path.join(fixturesRoot, "rust-workspace");

/** Level-1 only: skip cargo so CI without Rust stays deterministic. */
const level1 = new RustAnalyzer({ cargoMetadata: false });

describe("blankRustTrivia", () => {
  it("blanks comments after non-BMP characters using UTF-16 indices", () => {
    const cleaned = blankRustTrivia("😀\n// hide me\nuse crate::ok;\n");
    expect(cleaned).toContain("😀");
    expect(cleaned).not.toContain("hide me");
    expect(cleaned).toContain("use crate::ok;");
    expect(cleaned).not.toMatch(/\/\s*hide/);
  });
});

describe("expandUseTree", () => {
  it("expands nested braced use groups", () => {
    expect(expandUseTree("crate::util::{helper as h, nested::{Leaf, other}}")).toEqual([
      "crate::util::helper",
      "crate::util::nested::Leaf",
      "crate::util::nested::other",
    ]);
  });

  it("handles self in a group", () => {
    expect(expandUseTree("foo::{self, bar}")).toEqual(["foo", "foo::bar"]);
  });
});

describe("rustModCandidates", () => {
  it("resolves siblings for lib.rs and directory modules for foo.rs", () => {
    expect(rustModCandidates("src/lib.rs", "util")).toEqual(["src/util.rs", "src/util/mod.rs"]);
    expect(rustModCandidates("src/util.rs", "nested")).toEqual([
      "src/util/nested.rs",
      "src/util/nested/mod.rs",
    ]);
  });
});

describe("RustAnalyzer level 1", () => {
  it("supports .rs only", () => {
    expect(rustAnalyzer.supports("src/lib.rs")).toBe(true);
    expect(rustAnalyzer.supports("src/lib.cpp")).toBe(false);
  });

  it("extracts use, pub use, mod, path attrs, and extern crate", async () => {
    const result = await level1.analyze({
      repositoryRoot: fixturesRoot,
      filePaths: ["rust/src/lib.rs"],
    });

    const sample = result.files[0];
    expect(sample?.languageId).toBe("rust");
    expect(sample?.diagnostics).toBeUndefined();

    const bySpec = new Map(sample?.imports.map((entry) => [entry.specifier, entry]));

    expect(bySpec.get("util")?.resolvedPath).toBe("rust/src/util/mod.rs");
    expect(bySpec.get("renamed")?.resolvedPath).toBe("rust/src/pathmod/custom.rs");

    const reexport = bySpec.get("util::helper");
    expect(reexport?.isReExport).toBe(true);

    expect(bySpec.has("std::collections::HashMap")).toBe(true);
    expect(bySpec.has("crate::util::helper")).toBe(true);
    expect(bySpec.has("crate::util::nested::Leaf")).toBe(true);
    expect(bySpec.has("crate::util::nested::other")).toBe(true);
    expect(bySpec.has("super::missing")).toBe(true);
    expect(bySpec.get("super::missing")?.resolvedPath).toBeUndefined();
    expect(bySpec.has("libc")).toBe(true);

    // cfg-gated use must not appear
    expect(bySpec.has("only_with_feature::Thing")).toBe(false);
  });

  it("does not invent resolvedPath for missing mod declarations", async () => {
    const { mkdir, mkdtemp, writeFile } = await import("node:fs/promises");
    const os = await import("node:os");
    const root = await mkdtemp(path.join(os.tmpdir(), "axiomlet-rust-missing-"));
    await mkdir(path.join(root, "src"), { recursive: true });
    await writeFile(path.join(root, "src", "lib.rs"), "mod missing;\n", "utf8");

    const result = await level1.analyze({
      repositoryRoot: root,
      filePaths: ["src/lib.rs"],
    });
    const missing = result.files[0]?.imports.find((entry) => entry.specifier === "missing");
    expect(missing).toBeDefined();
    expect(missing?.resolvedPath).toBeUndefined();
  });

  it("resolves mod from main.rs", async () => {
    const result = await level1.analyze({
      repositoryRoot: fixturesRoot,
      filePaths: ["rust/src/main.rs"],
    });
    const sample = result.files[0];
    expect(sample?.imports[0]?.specifier).toBe("util");
    expect(sample?.imports[0]?.resolvedPath).toBe("rust/src/util/mod.rs");
  });
});

describe("RustAnalyzer level 2 (cargo metadata)", () => {
  it("falls back to level 1 when a non-git snapshot cannot be materialized", async () => {
    const isolated = await mkdtemp(path.join(os.tmpdir(), "axiomlet-rust-nongit-"));
    await mkdir(path.join(isolated, "src"), { recursive: true });
    await writeFile(
      path.join(isolated, "Cargo.toml"),
      '[package]\nname = "demo"\nversion = "0.1.0"\nedition = "2021"\n',
    );
    await writeFile(path.join(isolated, "src/lib.rs"), "mod util;\n", "utf8");
    await writeFile(path.join(isolated, "src/util.rs"), "pub fn util() {}\n", "utf8");

    let runnerCalls = 0;
    const runner: CargoMetadataRunner = async () => {
      runnerCalls += 1;
      return { spawnError: "should not run" };
    };
    const analyzer = new RustAnalyzer({ cargoMetadataRunner: runner });
    const wt = createFileContentProvider({
      repositoryRoot: isolated,
      changeSet: {},
    });
    const indexLike = {
      source: "index" as const,
      repositoryRoot: isolated,
      readText: async (repoRelativePath: string) => wt.readText(repoRelativePath),
      exists: async (repoRelativePath: string) => wt.exists(repoRelativePath),
    };
    const result = await analyzer.analyze({
      repositoryRoot: isolated,
      filePaths: ["src/lib.rs"],
      content: indexLike,
    });
    expect(runnerCalls).toBe(0);
    expect(result.files[0]?.diagnostics?.[0]?.message).toMatch(/snapshot materialize failed/i);
    expect(result.files[0]?.imports.some((entry) => entry.specifier === "util")).toBe(true);
  });

  it("falls back to level 1 with a warning when cargo cannot spawn", async () => {
    const runner: CargoMetadataRunner = async () => ({
      spawnError: "spawn cargo ENOENT",
    });
    const analyzer = new RustAnalyzer({ cargoMetadataRunner: runner });
    const result = await analyzer.analyze({
      repositoryRoot: rustRoot,
      filePaths: ["src/lib.rs"],
    });
    const sample = result.files[0];
    expect(sample?.diagnostics?.[0]?.severity).toBe("warning");
    expect(sample?.diagnostics?.[0]?.message).toMatch(/Cargo metadata unavailable/i);
    expect(sample?.imports.some((entry) => entry.specifier === "util")).toBe(true);
    expect(sample?.imports.find((entry) => entry.specifier === "util")?.resolvedPath).toBe(
      "src/util/mod.rs",
    );
  });

  it("falls back when cargo metadata --offline fails", async () => {
    const runner: CargoMetadataRunner = async () => ({
      exitCode: 101,
      stdout: "",
      stderr: "error: no Cargo.toml found",
    });
    const analyzer = new RustAnalyzer({ cargoMetadataRunner: runner });
    const result = await analyzer.analyze({
      repositoryRoot: rustRoot,
      filePaths: ["src/lib.rs"],
    });
    expect(result.files[0]?.diagnostics?.[0]?.message).toMatch(/cargo metadata --offline failed/i);
  });

  it("resolves crate:: and workspace package paths from mocked metadata", async () => {
    const runner: CargoMetadataRunner = async () => ({
      exitCode: 0,
      stderr: "",
      stdout: JSON.stringify({
        workspace_root: workspaceRoot,
        packages: [
          {
            name: "alpha_lib",
            manifest_path: path.join(workspaceRoot, "crates/alpha/Cargo.toml"),
            targets: [
              {
                kind: ["lib"],
                src_path: path.join(workspaceRoot, "crates/alpha/src/lib.rs"),
              },
            ],
          },
          {
            name: "beta_bin",
            manifest_path: path.join(workspaceRoot, "crates/beta/Cargo.toml"),
            targets: [
              {
                kind: ["lib"],
                src_path: path.join(workspaceRoot, "crates/beta/src/lib.rs"),
              },
            ],
          },
        ],
      }),
    });

    const analyzer = new RustAnalyzer({ cargoMetadataRunner: runner });
    const result = await analyzer.analyze({
      repositoryRoot: workspaceRoot,
      filePaths: ["crates/beta/src/lib.rs"],
    });
    const sample = result.files[0];
    expect(sample?.diagnostics).toBeUndefined();

    const bySpec = new Map(sample?.imports.map((entry) => [entry.specifier, entry]));
    expect(bySpec.get("alpha_lib::util::helper")?.resolvedPath).toBe("crates/alpha/src/util.rs");
    expect(bySpec.get("crate::local_mod::Leaf")?.resolvedPath).toBe(
      "crates/beta/src/local_mod/mod.rs",
    );
    expect(bySpec.get("local_mod")?.resolvedPath).toBe("crates/beta/src/local_mod/mod.rs");
  });

  it("loadCargoMetadata parses real offline output when cargo is available", async () => {
    const loaded = await loadCargoMetadata({
      repositoryRoot: workspaceRoot,
      manifestDir: "",
    });
    if (!loaded.ok) {
      // CI images may lack cargo; treat as soft skip with a clear assertion shape.
      expect(loaded.diagnostic.severity).toBe("warning");
      return;
    }
    expect(loaded.packagesByName.get("alpha_lib")?.libSrcPath).toBe("crates/alpha/src/lib.rs");
    expect(
      resolveWithCargoMetadata("alpha_lib::util::helper", "crates/beta/src/lib.rs", loaded),
    ).toContain("crates/alpha/src/util.rs");
  });
});
