import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { analyzeWithImportClosure } from "../../src/core/index.js";

const typeOnlyRoot = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
  "analyzers",
  "fixtures",
  "typeonly",
);

describe("analyzeWithImportClosure", () => {
  it("does not follow type-only imports into the closure", async () => {
    const analysis = await analyzeWithImportClosure({
      repositoryRoot: typeOnlyRoot,
      seedPaths: ["mixed.ts"],
    });

    const paths = analysis.files.map((file) => file.filePath).sort();
    // mixed imports value from b.js, so b.ts is followed; a.ts and c.ts are type-only only.
    expect(paths).toContain("mixed.ts");
    expect(paths).toContain("b.ts");
    expect(paths).not.toContain("a.ts");
    expect(paths).not.toContain("c.ts");
  });

  it("skips deleted-looking seeds that are not on disk by leaving them as read diagnostics only for existing seeds", async () => {
    const analysis = await analyzeWithImportClosure({
      repositoryRoot: typeOnlyRoot,
      seedPaths: ["mixed.ts", "does-not-exist.ts"],
    });
    expect(analysis.files.some((file) => file.filePath === "does-not-exist.ts")).toBe(true);
    expect(
      analysis.files.find((file) => file.filePath === "does-not-exist.ts")?.diagnostics?.[0]
        ?.severity,
    ).toBe("error");
  });
});
