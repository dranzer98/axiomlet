import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { parse as parseYaml } from "yaml";

const repoRoot = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "..");

describe("GitHub Action manifest", () => {
  it("defines a composite action with required metadata and inputs", async () => {
    const text = await readFile(path.join(repoRoot, "action.yml"), "utf8");
    const manifest = parseYaml(text) as {
      name: string;
      description: string;
      author: string;
      branding: { icon: string; color: string };
      inputs: Record<string, { default?: string; description?: string }>;
      outputs: Record<string, unknown>;
      runs: { using: string };
    };

    expect(manifest.name).toBe("Axiomlet Policy Check");
    expect(manifest.description.length).toBeGreaterThan(10);
    expect(manifest.author).toBe("Axiomlet");
    expect(manifest.branding.icon).toBe("check-square");
    expect(manifest.branding.color).toBe("blue");
    expect(manifest.runs.using).toBe("composite");
    expect(manifest.inputs["version"]?.default).toBe("0.4.2");
    expect(manifest.inputs["sarif-file"]).toBeDefined();
    expect(manifest.inputs["fail-on-findings"]?.default).toBe("true");
    expect(manifest.inputs["base"]?.default).toBe("");
    expect(manifest.inputs["base"]?.description ?? "").toContain("GITHUB_BASE_REF");
    expect(manifest.outputs["exit-code"]).toBeDefined();
    expect(manifest.outputs["sarif-file"]).toBeDefined();
    expect(text).toContain("AXIOMLET_INPUT_BASE:");
    expect(text).toContain('BASE_REF="${AXIOMLET_INPUT_BASE}"');
  });

  it("keeps root and action/action.yml identical for Marketplace and path pins", async () => {
    const root = await readFile(path.join(repoRoot, "action.yml"), "utf8");
    const nested = await readFile(path.join(repoRoot, "action", "action.yml"), "utf8");
    expect(nested).toBe(root);
  });
});

describe("pre-commit hook definitions", () => {
  it("exports staged and pre-push hooks with pinned dependencies", async () => {
    const text = await readFile(path.join(repoRoot, ".pre-commit-hooks.yaml"), "utf8");
    const hooks = parseYaml(text) as Array<{
      id: string;
      entry: string;
      additional_dependencies?: string[];
      stages?: string[];
    }>;

    const staged = hooks.find((hook) => hook.id === "axiomlet");
    const push = hooks.find((hook) => hook.id === "axiomlet-pre-push");
    expect(staged?.entry).toContain("check --staged");
    expect(staged?.additional_dependencies?.[0]).toBe("axiomlet@0.4.2");
    expect(push?.entry).toBe("axiomlet check");
    expect(push?.stages).toContain("pre-push");
  });
});
