import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { spawn } from "node:child_process";
import { describe, expect, it } from "vitest";

const repoRoot = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const scriptPath = path.join(repoRoot, "action", "resolve-action-base.sh");

async function runResolve(
  env: NodeJS.ProcessEnv,
): Promise<{ code: number | null; stdout: string; stderr: string }> {
  return new Promise((resolve, reject) => {
    const child = spawn("bash", [scriptPath], {
      env: { ...process.env, ...env },
      cwd: repoRoot,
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

describe("resolve-action-base.sh", () => {
  it("prefers GITHUB_BASE_REF when set", async () => {
    const result = await runResolve({
      GITHUB_BASE_REF: "main",
      GITHUB_EVENT_PATH: "",
    });
    expect(result.code).toBe(0);
    expect(result.stdout.trim()).toBe("origin/main");
  });

  it("reads pull_request.base.ref from GITHUB_EVENT_PATH", async () => {
    const dir = await mkdtemp(path.join(tmpdir(), "axiomlet-action-base-"));
    const eventPath = path.join(dir, "event.json");
    await writeFile(
      eventPath,
      JSON.stringify({
        pull_request: { base: { ref: "release/1.x" } },
      }),
      "utf8",
    );

    const result = await runResolve({
      GITHUB_BASE_REF: "",
      GITHUB_EVENT_PATH: eventPath,
    });
    expect(result.code).toBe(0);
    expect(result.stdout.trim()).toBe("origin/release/1.x");
  });

  it("fails clearly when no PR base is available", async () => {
    const result = await runResolve({
      GITHUB_BASE_REF: "",
      GITHUB_EVENT_PATH: "",
    });
    expect(result.code).toBe(2);
    expect(result.stderr).toContain("could not determine a Git base ref");
    expect(result.stderr).toContain("working-tree-only");
    expect(result.stderr).toContain("with.base");
  });

  it("ignores non-pull_request event payloads", async () => {
    const dir = await mkdtemp(path.join(tmpdir(), "axiomlet-action-base-"));
    const eventPath = path.join(dir, "event.json");
    await writeFile(eventPath, JSON.stringify({ ref: "refs/heads/main" }), "utf8");

    const result = await runResolve({
      GITHUB_BASE_REF: "",
      GITHUB_EVENT_PATH: eventPath,
    });
    expect(result.code).toBe(2);
    expect(result.stderr).toContain("could not determine a Git base ref");
  });
});

describe("GitHub Action base default wiring", () => {
  it("keeps resolve scripts identical next to each action.yml", async () => {
    const root = await readFile(path.join(repoRoot, "resolve-action-base.sh"), "utf8");
    const nested = await readFile(path.join(repoRoot, "action", "resolve-action-base.sh"), "utf8");
    expect(nested).toBe(root);
  });

  it("requires inferred or explicit base instead of working-tree-only check", async () => {
    const text = await readFile(path.join(repoRoot, "action.yml"), "utf8");
    expect(text).toContain("resolve-action-base.sh");
    expect(text).toContain("GITHUB_BASE_REF");
    expect(text).toContain("working-tree-only check");
    expect(text).not.toMatch(
      /elif \[\[ -n "\$\{\{ inputs\.base \}\}" \]\]; then\s+ARGS\+=\(--base/,
    );
  });
});
