import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { parse as parseYaml } from "yaml";

const repoRoot = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const workflowsDir = path.join(repoRoot, "examples", "github-workflows");

type Workflow = {
  on?: unknown;
  jobs?: Record<
    string,
    {
      steps?: Array<{ with?: Record<string, unknown>; run?: unknown }>;
    }
  >;
};

function triggerNames(on: unknown): string[] {
  if (typeof on === "string") {
    return [on];
  }
  if (Array.isArray(on)) {
    return on.filter((item): item is string => typeof item === "string");
  }
  if (on && typeof on === "object") {
    return Object.keys(on);
  }
  return [];
}

describe("example GitHub workflows", () => {
  it("are pull_request-only so a default-branch push cannot empty-check", async () => {
    const names = (await readdir(workflowsDir)).filter((name) => name.endsWith(".yml"));
    expect(names.length).toBeGreaterThan(0);

    for (const name of names) {
      const text = await readFile(path.join(workflowsDir, name), "utf8");
      const workflow = parseYaml(text) as Workflow;
      const triggers = triggerNames(workflow.on);

      expect(triggers, name).toContain("pull_request");
      expect(triggers, name).not.toContain("push");

      for (const job of Object.values(workflow.jobs ?? {})) {
        for (const step of job.steps ?? []) {
          const base = step.with?.["base"];
          if (typeof base === "string") {
            expect(base, name).not.toContain("default_branch");
          }
          if (typeof step.run === "string") {
            expect(step.run, name).not.toContain("default_branch");
          }
        }
      }
    }
  });
});
