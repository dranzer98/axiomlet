import { unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  assertSafeGitRevision,
  contentSourceForChangeSet,
  createFileContentProvider,
  createRevisionContentProvider,
  listSnapshotFilesMatchingGlobs,
  normalizeRepositoryRelativePath,
  readSnapshotBytes,
} from "../../src/git/content.js";
import { runGit } from "../../src/git/exec.js";
import { commitAll, createTempRepo, gitMutate, writeRepoFile } from "./temp-repo.js";

describe("FileContentProvider", () => {
  it("selects index for staged, head for base, working-tree otherwise", () => {
    expect(contentSourceForChangeSet({ staged: true })).toBe("index");
    expect(contentSourceForChangeSet({ baseRef: "abc" })).toBe("head");
    expect(contentSourceForChangeSet({})).toBe("working-tree");
  });

  it("reads policy text from a named revision and rejects unsafe refs", async () => {
    const { root } = await createTempRepo();
    await writeRepoFile(root, ".axiomlet.yml", "version: 1\nrules: {}\n");
    await commitAll(root, "base");
    const baseSha = (await gitMutate(root, ["rev-parse", "HEAD"])).trim();

    await writeRepoFile(root, ".axiomlet.yml", "version: 1\nrules:\n  protected-paths: false\n");
    await commitAll(root, "candidate");

    const trusted = createRevisionContentProvider(root, baseSha);
    const read = await trusted.readText(".axiomlet.yml");
    expect(read.ok).toBe(true);
    if (read.ok) {
      expect(read.content).toContain("rules: {}");
      expect(read.content).not.toContain("protected-paths");
    }

    expect(() => assertSafeGitRevision("-evil")).toThrow(/option/);
    expect(() => assertSafeGitRevision("HEAD:path")).toThrow(/:/);
    expect(() => createRevisionContentProvider(root, "")).toThrow(/non-empty/);
  });

  it("rejects path escape attempts", () => {
    expect(() => normalizeRepositoryRelativePath("/tmp/repo", "../outside")).toThrow(/escapes/);
    expect(() => normalizeRepositoryRelativePath("/tmp/repo", "/etc/passwd")).toThrow(/absolute/);
  });

  it("reads staged content and ignores later unstaged edits", async () => {
    const { root } = await createTempRepo();
    await writeRepoFile(root, "src/app.ts", "export const v = 'committed';\n");
    await commitAll(root, "base");

    await writeRepoFile(root, "src/app.ts", "export const v = 'staged';\n");
    await gitMutate(root, ["add", "src/app.ts"]);
    await writeRepoFile(root, "src/app.ts", "export const v = 'unstaged';\n");

    const staged = createFileContentProvider({
      repositoryRoot: root,
      changeSet: { staged: true },
    });
    const working = createFileContentProvider({
      repositoryRoot: root,
      changeSet: {},
    });

    const stagedRead = await staged.readText("src/app.ts");
    const workingRead = await working.readText("src/app.ts");
    expect(stagedRead.ok).toBe(true);
    expect(workingRead.ok).toBe(true);
    if (stagedRead.ok && workingRead.ok) {
      expect(stagedRead.content).toContain("staged");
      expect(stagedRead.content).not.toContain("unstaged");
      expect(workingRead.content).toContain("unstaged");
    }
  });

  it("reads staged content when the working-tree file was deleted", async () => {
    const { root } = await createTempRepo();
    await writeRepoFile(root, "keep.ts", "export const ok = 1;\n");
    await commitAll(root, "base");

    await writeRepoFile(root, "keep.ts", "export const ok = 2;\n");
    await gitMutate(root, ["add", "keep.ts"]);
    await unlink(path.join(root, "keep.ts"));

    const staged = createFileContentProvider({
      repositoryRoot: root,
      changeSet: { staged: true },
    });
    const working = createFileContentProvider({
      repositoryRoot: root,
      changeSet: {},
    });

    const stagedRead = await staged.readText("keep.ts");
    const workingRead = await working.readText("keep.ts");
    expect(stagedRead.ok).toBe(true);
    if (stagedRead.ok) {
      expect(stagedRead.content).toContain("ok = 2");
    }
    expect(workingRead.ok).toBe(false);
    if (!workingRead.ok) {
      expect(workingRead.reason).toBe("missing");
    }
  });

  it("reads unstaged working-tree modifications", async () => {
    const { root } = await createTempRepo();
    await writeRepoFile(root, "a.ts", "export const a = 1;\n");
    await commitAll(root, "base");
    await writeRepoFile(root, "a.ts", "export const a = 2;\n");

    const working = createFileContentProvider({
      repositoryRoot: root,
      changeSet: {},
    });
    const read = await working.readText("a.ts");
    expect(read.ok).toBe(true);
    if (read.ok) {
      expect(read.content).toContain("a = 2");
    }
  });

  it("reads new untracked files from the working tree", async () => {
    const { root } = await createTempRepo();
    await writeRepoFile(root, "new.ts", "export const neu = true;\n");

    const working = createFileContentProvider({
      repositoryRoot: root,
      changeSet: {},
    });
    const read = await working.readText("new.ts");
    expect(read.ok).toBe(true);
    if (read.ok) {
      expect(read.content).toContain("neu");
    }
    expect(await working.exists("new.ts")).toBe(true);
  });

  it("reads renamed paths from HEAD for base comparisons", async () => {
    const { root } = await createTempRepo();
    await writeRepoFile(root, "old.ts", "export const n = 1;\n");
    await commitAll(root, "base");
    const baseSha = (await gitMutate(root, ["rev-parse", "HEAD"])).trim();

    await gitMutate(root, ["mv", "old.ts", "renamed.ts"]);
    await writeRepoFile(root, "renamed.ts", "export const n = 2;\n");
    await commitAll(root, "rename");

    // Dirty working tree must not affect --base content.
    await writeRepoFile(root, "renamed.ts", "export const n = 999;\n");

    const head = createFileContentProvider({
      repositoryRoot: root,
      changeSet: { baseRef: baseSha },
    });
    const read = await head.readText("renamed.ts");
    expect(read.ok).toBe(true);
    if (read.ok) {
      expect(read.content).toContain("n = 2");
      expect(read.content).not.toContain("999");
    }
  });

  it("reports missing for deleted paths and handles binary blobs", async () => {
    const { root } = await createTempRepo();
    await writeRepoFile(root, "gone.ts", "export {};\n");
    await writeFile(path.join(root, "blob.bin"), Buffer.from([0x00, 0x01, 0x02, 0xff]));
    await commitAll(root, "with binary");
    await gitMutate(root, ["rm", "gone.ts"]);
    await gitMutate(root, ["add", "blob.bin"]);
    await gitMutate(root, ["commit", "-m", "delete and keep binary"]);

    const head = createFileContentProvider({
      repositoryRoot: root,
      changeSet: { baseRef: "HEAD~1" },
    });
    // After delete commit, gone.ts is missing at HEAD.
    const missing = await head.readText("gone.ts");
    expect(missing.ok).toBe(false);
    if (!missing.ok) {
      expect(missing.reason).toBe("missing");
    }

    const binary = await head.readText("blob.bin");
    expect(binary.ok).toBe(false);
    if (!binary.ok) {
      expect(binary.reason).toBe("binary");
    }
  });

  it("handles multiple files with different staging states", async () => {
    const { root } = await createTempRepo();
    await writeRepoFile(root, "only-staged.ts", "export const s = 1;\n");
    await writeRepoFile(root, "only-wt.ts", "export const w = 1;\n");
    await commitAll(root, "base");

    await writeRepoFile(root, "only-staged.ts", "export const s = 'staged';\n");
    await gitMutate(root, ["add", "only-staged.ts"]);
    await writeRepoFile(root, "only-staged.ts", "export const s = 'unstaged';\n");
    await writeRepoFile(root, "only-wt.ts", "export const w = 'wt';\n");
    await writeRepoFile(root, "untracked.ts", "export const u = 1;\n");

    const staged = createFileContentProvider({
      repositoryRoot: root,
      changeSet: { staged: true },
    });
    const working = createFileContentProvider({
      repositoryRoot: root,
      changeSet: {},
    });

    const stagedA = await staged.readText("only-staged.ts");
    const stagedB = await staged.readText("only-wt.ts");
    const wtA = await working.readText("only-staged.ts");
    const wtU = await working.readText("untracked.ts");

    expect(stagedA.ok && stagedA.content).toContain("staged");
    expect(stagedA.ok && stagedA.content).not.toContain("unstaged");
    // only-wt was not staged; index still has committed content.
    expect(stagedB.ok && stagedB.content).toContain("w = 1");
    expect(wtA.ok && wtA.content).toContain("unstaged");
    expect(wtU.ok && wtU.content).toContain("u = 1");
    expect(await staged.exists("untracked.ts")).toBe(false);
  });

  it("still refuses mutating git via runGit", async () => {
    const { root } = await createTempRepo();
    await expect(runGit({ cwd: root, args: ["add", "."] })).rejects.toThrow(
      /Refusing to run non-read-only/,
    );
  });

  it("exists returns false for escape paths instead of throwing", async () => {
    const { root } = await createTempRepo();
    const working = createFileContentProvider({
      repositoryRoot: root,
      changeSet: {},
    });
    await expect(working.exists("../outside")).resolves.toBe(false);
    await expect(working.exists("/etc/passwd")).resolves.toBe(false);
    const read = await working.readText("../outside");
    expect(read.ok).toBe(false);
  });

  it("refuses working-tree symlinks that escape the repository", async () => {
    const { symlink } = await import("node:fs/promises");
    const os = await import("node:os");
    const { root } = await createTempRepo();
    const outside = path.join(os.tmpdir(), `axiomlet-outside-${Date.now()}.txt`);
    await writeFile(outside, "secret\n", "utf8");
    await symlink(outside, path.join(root, "escape.txt"));

    const working = createFileContentProvider({
      repositoryRoot: root,
      changeSet: {},
    });
    expect(await working.exists("escape.txt")).toBe(false);
    const read = await working.readText("escape.txt");
    expect(read.ok).toBe(false);
    if (!read.ok) {
      expect(read.reason).toBe("error");
      expect(read.message).toMatch(/symlink/i);
    }
  });

  it("lists and hashes staged files, ignoring dirty working-tree bytes", async () => {
    const { root } = await createTempRepo();
    await writeRepoFile(root, "schemas/user.json", '{"ok":true}\n');
    await commitAll(root, "base");

    await writeRepoFile(root, "schemas/user.json", '{"ok":"staged"}\n');
    await gitMutate(root, ["add", "schemas/user.json"]);
    await writeRepoFile(root, "schemas/user.json", '{"ok":"dirty"}\n');

    const staged = createFileContentProvider({
      repositoryRoot: root,
      changeSet: { staged: true },
    });
    const working = createFileContentProvider({
      repositoryRoot: root,
      changeSet: {},
    });

    expect(await listSnapshotFilesMatchingGlobs(staged, ["schemas/**/*.json"])).toEqual([
      "schemas/user.json",
    ]);
    const stagedBytes = await readSnapshotBytes(staged, "schemas/user.json");
    const workingBytes = await readSnapshotBytes(working, "schemas/user.json");
    expect(stagedBytes.ok).toBe(true);
    expect(workingBytes.ok).toBe(true);
    if (stagedBytes.ok && workingBytes.ok) {
      expect(stagedBytes.content.toString("utf8")).toContain("staged");
      expect(workingBytes.content.toString("utf8")).toContain("dirty");
    }
  });
});
