import { unlink } from "node:fs/promises";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { runCli } from "../../src/cli/index.js";
import { analyzeWithImportClosure } from "../../src/core/index.js";
import { createFileContentProvider } from "../../src/git/content.js";
import { commitAll, createTempRepo, gitMutate, writeRepoFile } from "../git/temp-repo.js";

async function writeConfig(root: string, body: string): Promise<void> {
  await writeRepoFile(root, ".axiomlet.yml", body);
}

describe("snapshot-correct analysis", () => {
  it("staged check analyzes staged imports, not later unstaged imports", async () => {
    const { root } = await createTempRepo();
    await writeRepoFile(root, "src/safe.ts", "export const safe = 1;\n");
    await writeRepoFile(root, "src/app.ts", "export const app = 1;\n");
    await writeConfig(
      root,
      `version: 1
rules:
  no-forbidden-imports:
    severity: error
    options:
      forbidden:
        - lodash
`,
    );
    await commitAll(root, "base");

    // Stage a clean version, then add a forbidden import only in the working tree.
    await writeRepoFile(root, "src/app.ts", 'export const app = "staged";\n');
    await gitMutate(root, ["add", "src/app.ts"]);
    await writeRepoFile(root, "src/app.ts", 'import "lodash";\nexport const app = "unstaged";\n');

    const staged = await runCli(["check", "--staged", "--format", "json"], { cwd: root });
    expect(staged.exitCode).toBe(0);
    const stagedJson = JSON.parse(staged.stdout) as { findings: unknown[] };
    expect(stagedJson.findings).toHaveLength(0);

    const working = await runCli(["check", "--format", "json"], { cwd: root });
    expect(working.exitCode).toBe(1);
    const workingJson = JSON.parse(working.stdout) as {
      findings: Array<{ ruleId: string; message: string }>;
    };
    expect(workingJson.findings.some((f) => f.ruleId === "no-forbidden-imports")).toBe(true);
  });

  it("staged analysis still works when the working-tree file is deleted", async () => {
    const { root } = await createTempRepo();
    await writeRepoFile(root, "src/app.ts", "export const app = 1;\n");
    await writeConfig(
      root,
      `version: 1
rules:
  no-forbidden-imports:
    severity: error
    options:
      forbidden:
        - lodash
`,
    );
    await commitAll(root, "base");

    await writeRepoFile(root, "src/app.ts", 'import "lodash";\nexport const app = 2;\n');
    await gitMutate(root, ["add", "src/app.ts"]);
    await unlink(path.join(root, "src/app.ts"));

    const staged = await runCli(["check", "--staged", "--format", "json"], { cwd: root });
    expect(staged.exitCode).toBe(1);
    const json = JSON.parse(staged.stdout) as {
      findings: Array<{ ruleId: string }>;
    };
    expect(json.findings.some((f) => f.ruleId === "no-forbidden-imports")).toBe(true);
  });

  it("analyzeWithImportClosure uses the provided content snapshot", async () => {
    const { root } = await createTempRepo();
    await writeRepoFile(root, "src/app.ts", "export const app = 1;\n");
    await commitAll(root, "base");

    await writeRepoFile(root, "src/app.ts", 'import "./missing-only-unstaged.js";\n');
    await gitMutate(root, ["add", "src/app.ts"]);
    await writeRepoFile(
      root,
      "src/app.ts",
      'import "./present-only-unstaged.js";\nexport const x = 1;\n',
    );
    await writeRepoFile(root, "src/present-only-unstaged.ts", "export {};\n");

    const stagedContent = createFileContentProvider({
      repositoryRoot: root,
      changeSet: { staged: true },
    });
    const stagedAnalysis = await analyzeWithImportClosure({
      repositoryRoot: root,
      seedPaths: ["src/app.ts"],
      content: stagedContent,
    });
    const stagedImports = stagedAnalysis.files[0]?.imports.map((i) => i.specifier) ?? [];
    expect(stagedImports).toContain("./missing-only-unstaged.js");
    expect(stagedImports).not.toContain("./present-only-unstaged.js");

    const wtContent = createFileContentProvider({
      repositoryRoot: root,
      changeSet: {},
    });
    const wtAnalysis = await analyzeWithImportClosure({
      repositoryRoot: root,
      seedPaths: ["src/app.ts"],
      content: wtContent,
    });
    const wtImports = wtAnalysis.files[0]?.imports.map((i) => i.specifier) ?? [];
    expect(wtImports).toContain("./present-only-unstaged.js");
  });

  it("base comparison uses HEAD content rather than dirty working tree", async () => {
    const { root } = await createTempRepo();
    await writeRepoFile(root, "src/app.ts", "export const app = 1;\n");
    await writeConfig(
      root,
      `version: 1
rules:
  no-forbidden-imports:
    severity: error
    options:
      forbidden:
        - lodash
`,
    );
    await commitAll(root, "base");
    const baseSha = (await gitMutate(root, ["rev-parse", "HEAD"])).trim();

    await writeRepoFile(root, "src/app.ts", 'export const app = "feature";\n');
    await commitAll(root, "feature");

    // Dirty WT introduces a forbidden import that is not in HEAD.
    await writeRepoFile(root, "src/app.ts", 'import "lodash";\nexport const app = "dirty";\n');

    const result = await runCli(["check", "--base", baseSha, "--format", "json"], {
      cwd: root,
    });
    expect(result.exitCode).toBe(0);
    const json = JSON.parse(result.stdout) as { findings: unknown[] };
    expect(json.findings).toHaveLength(0);
  });
});
