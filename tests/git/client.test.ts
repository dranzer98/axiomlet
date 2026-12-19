import { readFile } from "node:fs/promises";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { SystemGitClient } from "../../src/git/client.js";
import { runGit } from "../../src/git/exec.js";
import { commitAll, createTempRepo, gitMutate, writeRepoFile } from "./temp-repo.js";

describe("SystemGitClient", () => {
  const client = new SystemGitClient();

  it("rejects a --base ref that looks like a Git option", async () => {
    const { root } = await createTempRepo();
    await expect(
      client.getChangedFiles({ repositoryRoot: root, baseRef: "-evil" }),
    ).rejects.toThrow(/looks like an option/);
  });

  it("detects working-tree changes including untracked and paths with spaces", async () => {
    const { root } = await createTempRepo();
    await writeRepoFile(root, "src/app.ts", "export {}\n");
    await writeRepoFile(root, "dir with spaces/note.ts", "export {}\n");
    await commitAll(root, "add files");

    await writeRepoFile(root, "src/app.ts", "export const x = 1;\n");
    await writeRepoFile(root, "dir with spaces/new file.ts", "export {}\n");

    const changeSet = await client.getChangedFiles({ repositoryRoot: root });
    const byPath = new Map(changeSet.files.map((f) => [f.path, f]));

    expect(byPath.get("src/app.ts")?.kind).toBe("modified");
    expect(byPath.get("dir with spaces/new file.ts")?.kind).toBe("added");
  });

  it("detects staged-only changes and ignores unstaged/untracked", async () => {
    const { root } = await createTempRepo();
    await writeRepoFile(root, "staged.ts", "a\n");
    await writeRepoFile(root, "unstaged.ts", "b\n");
    await commitAll(root, "base");

    await writeRepoFile(root, "staged.ts", "a2\n");
    await gitMutate(root, ["add", "staged.ts"]);
    await writeRepoFile(root, "unstaged.ts", "b2\n");
    await writeRepoFile(root, "untracked.ts", "c\n");

    const changeSet = await client.getChangedFiles({
      repositoryRoot: root,
      staged: true,
    });
    expect(changeSet.staged).toBe(true);
    expect(changeSet.files.map((f) => f.path)).toEqual(["staged.ts"]);
  });

  it("compares against --base and handles deletes and renames", async () => {
    const { root } = await createTempRepo();
    await writeRepoFile(root, "keep.ts", "1\n");
    await writeRepoFile(root, "gone.ts", "2\n");
    await writeRepoFile(root, "old name.ts", "3\n");
    await commitAll(root, "base commit");
    const baseSha = (await gitMutate(root, ["rev-parse", "HEAD"])).trim();

    await gitMutate(root, ["rm", "gone.ts"]);
    await gitMutate(root, ["mv", "old name.ts", "new name.ts"]);
    await writeRepoFile(root, "keep.ts", "1b\n");
    await commitAll(root, "feature commit");

    const changeSet = await client.getChangedFiles({
      repositoryRoot: root,
      baseRef: baseSha,
    });
    expect(changeSet.baseRef).toBe(baseSha);

    const byPath = new Map(changeSet.files.map((f) => [f.path, f]));
    expect(byPath.get("gone.ts")?.kind).toBe("deleted");
    expect(byPath.get("keep.ts")?.kind).toBe("modified");
    const renamed = byPath.get("new name.ts");
    expect(renamed?.kind).toBe("renamed");
    expect(renamed?.previousPath).toBe("old name.ts");
  });

  it("rejects unknown base refs and never mutates the working tree via runGit", async () => {
    const { root } = await createTempRepo();
    await expect(
      client.getChangedFiles({ repositoryRoot: root, baseRef: "no-such-ref" }),
    ).rejects.toThrow(/Unknown or invalid Git base reference/);

    await expect(runGit({ cwd: root, args: ["add", "."] })).rejects.toThrow(
      /Refusing to run non-read-only/,
    );

    const readmeBefore = await readFile(path.join(root, "README.md"), "utf8");
    await client.getChangedFiles({ repositoryRoot: root });
    const readmeAfter = await readFile(path.join(root, "README.md"), "utf8");
    expect(readmeAfter).toBe(readmeBefore);
  });

  it("detects staged renames and staged deletes", async () => {
    const { root } = await createTempRepo();
    await writeRepoFile(root, "keep.ts", "1\n");
    await writeRepoFile(root, "gone.ts", "2\n");
    await writeRepoFile(root, "old.ts", "3\n");
    await commitAll(root, "base");

    await gitMutate(root, ["rm", "gone.ts"]);
    await gitMutate(root, ["mv", "old.ts", "renamed.ts"]);

    const changeSet = await client.getChangedFiles({
      repositoryRoot: root,
      staged: true,
    });
    const byPath = new Map(changeSet.files.map((f) => [f.path, f]));
    expect(byPath.get("gone.ts")?.kind).toBe("deleted");
    expect(byPath.get("renamed.ts")?.kind).toBe("renamed");
    expect(byPath.get("renamed.ts")?.previousPath).toBe("old.ts");
  });

  it("includes both staged and unstaged changes in the default working-tree mode", async () => {
    const { root } = await createTempRepo();
    await writeRepoFile(root, "staged.ts", "a\n");
    await writeRepoFile(root, "unstaged.ts", "b\n");
    await commitAll(root, "base");

    await writeRepoFile(root, "staged.ts", "a2\n");
    await gitMutate(root, ["add", "staged.ts"]);
    await writeRepoFile(root, "unstaged.ts", "b2\n");
    await writeRepoFile(root, "untracked.ts", "c\n");

    const changeSet = await client.getChangedFiles({ repositoryRoot: root });
    const paths = changeSet.files.map((f) => f.path).sort();
    expect(paths).toEqual(["staged.ts", "unstaged.ts", "untracked.ts"]);
  });

  it("detects unstaged renames in the working tree", async () => {
    const { root } = await createTempRepo();
    await writeRepoFile(root, "before.ts", "same content for rename detection\n");
    await commitAll(root, "base");

    await gitMutate(root, ["mv", "before.ts", "after.ts"]);

    const changeSet = await client.getChangedFiles({ repositoryRoot: root });
    const renamed = changeSet.files.find((f) => f.path === "after.ts");
    expect(renamed?.kind).toBe("renamed");
    expect(renamed?.previousPath).toBe("before.ts");
  });

  it("detects copied files against --base via -C", async () => {
    const { root } = await createTempRepo();
    const body = `${"export const shared = 1;\n".repeat(20)}// marker for copy detection\n`;
    await writeRepoFile(root, "src/original.ts", body);
    await commitAll(root, "base commit");
    const baseSha = (await gitMutate(root, ["rev-parse", "HEAD"])).trim();

    await writeRepoFile(root, "src/copied.ts", body);
    await commitAll(root, "add copy");

    const changeSet = await client.getChangedFiles({
      repositoryRoot: root,
      baseRef: baseSha,
    });
    const copied = changeSet.files.find((f) => f.path === "src/copied.ts");
    expect(copied?.kind).toBe("added");
  });

  it("reads commit subjects for baseRef...HEAD oldest first", async () => {
    const { root } = await createTempRepo();
    await writeRepoFile(root, "a.ts", "1\n");
    await commitAll(root, "base commit");
    const baseSha = (await gitMutate(root, ["rev-parse", "HEAD"])).trim();

    await writeRepoFile(root, "a.ts", "2\n");
    await commitAll(root, "feat: first");
    await writeRepoFile(root, "a.ts", "3\n");
    await commitAll(root, "feat: second");

    const subjects = await client.getCommitSubjects({
      repositoryRoot: root,
      baseRef: baseSha,
    });
    expect(subjects).toEqual(["feat: first", "feat: second"]);
  });
});
