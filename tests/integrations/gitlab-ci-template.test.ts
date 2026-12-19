import { spawn } from "node:child_process";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { parse as parseYaml } from "yaml";
import { commitAll, createTempRepo, gitMutate, writeRepoFile } from "../git/temp-repo.js";

const repoRoot = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const templatePath = path.join(repoRoot, "integrations", "gitlab", "axiomlet.gitlab-ci.yml");

interface GitlabTemplate {
  ".axiomlet_base": {
    before_script: string[];
  };
}

async function loadResolveScript(): Promise<string> {
  const text = await readFile(templatePath, "utf8");
  const parsed = parseYaml(text) as GitlabTemplate;
  const blocks = parsed[".axiomlet_base"].before_script.filter(
    (block) => !block.includes("npm install --global"),
  );
  expect(blocks.length).toBeGreaterThan(0);
  return blocks.join("\n");
}

async function runResolve(
  cwd: string,
  env: NodeJS.ProcessEnv,
): Promise<{ code: number | null; stdout: string; stderr: string }> {
  const script = await loadResolveScript();
  return await new Promise((resolve, reject) => {
    const child = spawn("bash", ["-c", `${script}\nprintf '%s\\n' "\${AXIOMLET_BASE}"`], {
      cwd,
      env: {
        ...process.env,
        AXIOMLET_BASE: "",
        CI_MERGE_REQUEST_TARGET_BRANCH_NAME: "",
        CI_COMMIT_BRANCH: "",
        CI_DEFAULT_BRANCH: "",
        CI_COMMIT_BEFORE_SHA: "",
        ...env,
      },
    });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (chunk: Buffer) => {
      stdout += chunk.toString("utf8");
    });
    child.stderr.on("data", (chunk: Buffer) => {
      stderr += chunk.toString("utf8");
    });
    child.on("error", reject);
    child.on("close", (code) => {
      resolve({ code, stdout, stderr });
    });
  });
}

async function gitOutput(cwd: string, args: string[]): Promise<string> {
  return await gitMutate(cwd, args);
}

describe("GitLab CI template", () => {
  it("does not default AXIOMLET_BASE to origin/main", async () => {
    const text = await readFile(templatePath, "utf8");
    expect(text).not.toContain("AXIOMLET_BASE:-origin/main");
    expect(text).toContain("CI_COMMIT_BEFORE_SHA");
    expect(text).toContain("CI_MERGE_REQUEST_TARGET_BRANCH_NAME");
  });

  it("resolves merge request pipelines to the target branch", async () => {
    const { root } = await createTempRepo();
    await writeRepoFile(root, "src/app.ts", "export const app = 1;\n");
    await commitAll(root, "base");
    await gitMutate(root, ["checkout", "-b", "feature"]);
    await writeRepoFile(root, "src/app.ts", "export const app = 2;\n");
    await commitAll(root, "feature");
    await gitMutate(root, ["remote", "add", "origin", root]);
    await gitMutate(root, ["fetch", "origin", "main"]);

    const result = await runResolve(root, {
      CI_PIPELINE_SOURCE: "merge_request_event",
      CI_MERGE_REQUEST_TARGET_BRANCH_NAME: "main",
    });
    expect(result.code).toBe(0);
    expect(result.stdout.trim()).toBe("origin/main");
    const changed = await gitOutput(root, ["diff", "--name-only", "origin/main...HEAD"]);
    expect(changed).toContain("src/app.ts");
  });

  it("compares default-branch pipelines to CI_COMMIT_BEFORE_SHA, not the current tip", async () => {
    const { root } = await createTempRepo();
    await writeRepoFile(root, "src/app.ts", "export const app = 1;\n");
    await commitAll(root, "base");
    const before = (await gitOutput(root, ["rev-parse", "HEAD"])).trim();
    await writeRepoFile(root, "src/app.ts", "export const app = 2;\n");
    await commitAll(root, "landed");
    await gitMutate(root, ["remote", "add", "origin", root]);
    await gitMutate(root, ["fetch", "origin", "main"]);

    const head = (await gitOutput(root, ["rev-parse", "HEAD"])).trim();
    const originMain = (await gitOutput(root, ["rev-parse", "origin/main"])).trim();
    expect(originMain).toBe(head);
    const emptyIfSelf = await gitOutput(root, ["diff", "--name-only", "origin/main...HEAD"]);
    expect(emptyIfSelf.trim()).toBe("");

    const result = await runResolve(root, {
      CI_COMMIT_BRANCH: "main",
      CI_DEFAULT_BRANCH: "main",
      CI_COMMIT_BEFORE_SHA: before,
    });
    expect(result.code).toBe(0);
    expect(result.stdout.trim()).toBe(before);
    const changed = await gitOutput(root, ["diff", "--name-only", `${before}...HEAD`]);
    expect(changed).toContain("src/app.ts");
  });

  it("fails closed when a default-branch pipeline is missing the previous SHA", async () => {
    const { root } = await createTempRepo();
    const result = await runResolve(root, {
      CI_COMMIT_BRANCH: "main",
      CI_DEFAULT_BRANCH: "main",
      CI_COMMIT_BEFORE_SHA: "",
    });
    expect(result.code).toBe(2);
    expect(result.stderr).toContain("CI_COMMIT_BEFORE_SHA");
    expect(result.stderr).toContain("empty");
  });

  it("fails closed when CI_COMMIT_BEFORE_SHA is the GitLab all-zero SHA", async () => {
    const { root } = await createTempRepo();
    const result = await runResolve(root, {
      CI_COMMIT_BRANCH: "main",
      CI_DEFAULT_BRANCH: "main",
      CI_COMMIT_BEFORE_SHA: "0000000000000000000000000000000000000000",
    });
    expect(result.code).toBe(2);
    expect(result.stderr).toContain("CI_COMMIT_BEFORE_SHA");
  });

  it("fails closed when a default-branch override compares the tip to itself", async () => {
    const { root } = await createTempRepo();
    await writeRepoFile(root, "src/app.ts", "export const app = 1;\n");
    await commitAll(root, "base");
    await gitMutate(root, ["remote", "add", "origin", root]);
    await gitMutate(root, ["fetch", "origin", "main"]);

    const result = await runResolve(root, {
      CI_COMMIT_BRANCH: "main",
      CI_DEFAULT_BRANCH: "main",
      AXIOMLET_BASE: "origin/main",
    });
    expect(result.code).toBe(2);
    expect(result.stderr).toContain("current tip");
    expect(result.stderr).toContain("0 files");
  });
});
