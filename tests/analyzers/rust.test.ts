import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { expandUseTree, rustAnalyzer, rustModCandidates } from "../../src/analyzers/rust/index.js";

const fixturesRoot = path.join(path.dirname(fileURLToPath(import.meta.url)), "fixtures");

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

describe("RustAnalyzer", () => {
  it("supports .rs only", () => {
    expect(rustAnalyzer.supports("src/lib.rs")).toBe(true);
    expect(rustAnalyzer.supports("src/lib.cpp")).toBe(false);
  });

  it("extracts use, pub use, mod, path attrs, and extern crate", async () => {
    const result = await rustAnalyzer.analyze({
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
    expect(bySpec.has("libc")).toBe(true);

    // cfg-gated use must not appear
    expect(bySpec.has("only_with_feature::Thing")).toBe(false);
  });

  it("resolves mod from main.rs", async () => {
    const result = await rustAnalyzer.analyze({
      repositoryRoot: fixturesRoot,
      filePaths: ["rust/src/main.rs"],
    });
    const sample = result.files[0];
    expect(sample?.imports[0]?.specifier).toBe("util");
    expect(sample?.imports[0]?.resolvedPath).toBe("rust/src/util/mod.rs");
  });
});
