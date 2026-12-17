import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import { spawn } from "node:child_process";
import os from "node:os";
import path from "node:path";

export interface TempRepo {
  root: string;
}

async function git(cwd: string, args: string[]): Promise<string> {
  return await new Promise<string>((resolve, reject) => {
    const child = spawn("git", args, {
      cwd,
      env: {
        ...process.env,
        GIT_AUTHOR_NAME: "Axiomlet Test",
        GIT_AUTHOR_EMAIL: "test@axiomlet.local",
        GIT_COMMITTER_NAME: "Axiomlet Test",
        GIT_COMMITTER_EMAIL: "test@axiomlet.local",
        GIT_TERMINAL_PROMPT: "0",
        GIT_CONFIG_COUNT: "1",
        GIT_CONFIG_KEY_0: "commit.gpgsign",
        GIT_CONFIG_VALUE_0: "false",
        GIT_PAGER: "cat",
      },
      stdio: ["ignore", "pipe", "pipe"],
    });
    const out: Buffer[] = [];
    const err: Buffer[] = [];
    child.stdout.on("data", (c: Buffer) => out.push(c));
    child.stderr.on("data", (c: Buffer) => err.push(c));
    child.on("error", reject);
    child.on("close", (code) => {
      if (code !== 0) {
        reject(new Error(`git ${args.join(" ")} failed: ${Buffer.concat(err).toString("utf8")}`));
        return;
      }
      resolve(Buffer.concat(out).toString("utf8"));
    });
  });
}

export async function createTempRepo(): Promise<TempRepo> {
  const root = await mkdtemp(path.join(os.tmpdir(), "axiomlet-git-"));
  await git(root, ["init", "-b", "main"]);
  await writeFile(path.join(root, "README.md"), "# fixture\n", "utf8");
  await git(root, ["add", "README.md"]);
  await git(root, ["commit", "-m", "initial"]);
  return { root };
}

export async function writeRepoFile(
  root: string,
  relativePath: string,
  contents: string,
): Promise<void> {
  const absolute = path.join(root, relativePath);
  await mkdir(path.dirname(absolute), { recursive: true });
  await writeFile(absolute, contents, "utf8");
}

export async function commitAll(root: string, message: string): Promise<void> {
  await git(root, ["add", "-A"]);
  await git(root, ["commit", "-m", message]);
}

export async function gitMutate(root: string, args: string[]): Promise<string> {
  return git(root, args);
}
