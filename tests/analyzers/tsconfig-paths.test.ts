import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { PathResolver, typescriptAnalyzer } from "../../src/analyzers/index.js";
import { analyzeWithImportClosure } from "../../src/core/index.js";
import { createFileContentProvider } from "../../src/git/content.js";
import { commitAll, createTempRepo, gitMutate, writeRepoFile } from "../git/temp-repo.js";

const aliasesRoot = path.join(path.dirname(fileURLToPath(import.meta.url)), "fixtures", "aliases");

const monorepoRoot = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
  "fixtures",
  "monorepo",
);

describe("PathResolver / tsconfig paths", () => {
  it("resolves pattern and exact path aliases", async () => {
    const resolver = new PathResolver({ repositoryRoot: aliasesRoot });
    const result = await typescriptAnalyzer.analyze({
      repositoryRoot: aliasesRoot,
      filePaths: ["src/consumer.ts"],
      pathResolver: resolver,
    });

    const imports = result.files[0]?.imports ?? [];
    expect(imports.find((entry) => entry.specifier === "@app/domain/user.js")?.resolvedPath).toBe(
      "src/domain/user.js",
    );
    expect(imports.find((entry) => entry.specifier === "@app/infra/db.js")?.resolvedPath).toBe(
      "src/infra/db.js",
    );
    expect(imports.find((entry) => entry.specifier === "@exact")?.resolvedPath).toBe(
      "src/domain/user.ts",
    );
    expect(imports.find((entry) => entry.specifier === "@exact")?.isTypeOnly).toBe(true);
  });

  it("does not invent resolutions for unmatched packages", () => {
    const resolver = new PathResolver({ repositoryRoot: aliasesRoot });
    expect(resolver.resolveAlias("src/consumer.ts", "lodash")).toBeUndefined();
    expect(resolver.resolveAlias("src/consumer.ts", "node:fs")).toBeUndefined();
  });

  it("uses the nearest nested package tsconfig in a monorepo", async () => {
    const resolver = new PathResolver({ repositoryRoot: monorepoRoot });
    const result = await analyzeWithImportClosure({
      repositoryRoot: monorepoRoot,
      seedPaths: ["packages/app/src/main.ts"],
      pathResolver: resolver,
    });

    const main = result.files.find((file) => file.filePath === "packages/app/src/main.ts");
    expect(main).toBeDefined();
    expect(main?.imports.find((entry) => entry.specifier === "@lib/core")?.resolvedPath).toBe(
      "packages/lib/src/index.ts",
    );
    expect(main?.imports.find((entry) => entry.specifier === "@app/local.js")?.resolvedPath).toBe(
      "packages/app/src/local.ts",
    );
  });

  it("honors an explicit languages.typescript.tsconfig path", async () => {
    const resolver = new PathResolver({
      repositoryRoot: monorepoRoot,
      explicitTsconfig: "packages/app/tsconfig.json",
    });
    // File under lib would normally see lib tsconfig; explicit forces app mappings.
    expect(resolver.resolveAlias("packages/lib/src/index.ts", "@lib/core")).toBe(
      "packages/lib/src/index.ts",
    );
    expect(resolver.resolveAlias("packages/lib/src/index.ts", "@lib/util")).toBeUndefined();
  });

  it("reads staged tsconfig path maps instead of dirty working-tree files", async () => {
    const { root } = await createTempRepo();
    await writeRepoFile(
      root,
      "tsconfig.json",
      JSON.stringify({
        compilerOptions: { baseUrl: ".", paths: { "@ok/*": ["src/ok/*"] } },
      }),
    );
    await writeRepoFile(root, "src/ok/value.ts", "export const value = 1;\n");
    await writeRepoFile(root, "src/bad/value.ts", "export const value = 2;\n");
    await writeRepoFile(root, "src/consumer.ts", 'export { value } from "@ok/value.js";\n');
    await commitAll(root, "base");

    await writeRepoFile(
      root,
      "tsconfig.json",
      JSON.stringify({
        compilerOptions: { baseUrl: ".", paths: { "@staged/*": ["src/bad/*"] } },
      }),
    );
    await gitMutate(root, ["add", "tsconfig.json"]);
    await writeRepoFile(
      root,
      "tsconfig.json",
      JSON.stringify({
        compilerOptions: { baseUrl: ".", paths: { "@ok/*": ["src/ok/*"] } },
      }),
    );

    const staged = await PathResolver.create({
      repositoryRoot: root,
      content: createFileContentProvider({
        repositoryRoot: root,
        changeSet: { staged: true },
      }),
    });
    expect(staged.resolveAlias("src/consumer.ts", "@staged/value.js")).toBe("src/bad/value.js");
    expect(staged.resolveAlias("src/consumer.ts", "@ok/value.js")).toBeUndefined();

    const working = await PathResolver.create({
      repositoryRoot: root,
      content: createFileContentProvider({
        repositoryRoot: root,
        changeSet: {},
      }),
    });
    expect(working.resolveAlias("src/consumer.ts", "@ok/value.js")).toBe("src/ok/value.js");
    expect(working.resolveAlias("src/consumer.ts", "@staged/value.js")).toBeUndefined();
  });

  it("follows in-repo tsconfig extends from the HEAD snapshot", async () => {
    const { root } = await createTempRepo();
    await writeRepoFile(
      root,
      "tsconfig.base.json",
      JSON.stringify({
        compilerOptions: { baseUrl: ".", paths: { "@base/*": ["src/base/*"] } },
      }),
    );
    await writeRepoFile(
      root,
      "tsconfig.json",
      JSON.stringify({
        extends: "./tsconfig.base.json",
        compilerOptions: { baseUrl: "." },
      }),
    );
    await writeRepoFile(root, "src/base/value.ts", "export const value = 1;\n");
    await writeRepoFile(root, "src/consumer.ts", 'export { value } from "@base/value.js";\n');
    await commitAll(root, "base");

    await writeRepoFile(
      root,
      "tsconfig.base.json",
      JSON.stringify({
        compilerOptions: { baseUrl: ".", paths: { "@dirty/*": ["src/dirty/*"] } },
      }),
    );

    const head = await PathResolver.create({
      repositoryRoot: root,
      content: createFileContentProvider({
        repositoryRoot: root,
        changeSet: { baseRef: "HEAD" },
      }),
    });
    expect(head.resolveAlias("src/consumer.ts", "@base/value.js")).toBe("src/base/value.js");
    expect(head.resolveAlias("src/consumer.ts", "@dirty/value.js")).toBeUndefined();
  });
});
