import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import type { Finding, RuleContext } from "../../src/index.js";
import { computeGeneratedStampContents, generatedFilesRule } from "../../src/rules/index.js";

async function tempRoot(): Promise<string> {
  return mkdtemp(path.join(os.tmpdir(), "axiomlet-generated-files-"));
}

describe("generated-files", () => {
  it("validates groups", () => {
    expect(() => generatedFilesRule.validateOptions({})).toThrow(/groups/);
    expect(() =>
      generatedFilesRule.validateOptions({
        groups: [{ inputs: ["a"], outputs: [] }],
      }),
    ).toThrow(/outputs/);
  });

  it("requires outputs in the change set when inputs change", async () => {
    const root = await tempRoot();
    await mkdir(path.join(root, "schemas"), { recursive: true });
    await mkdir(path.join(root, "src", "generated"), { recursive: true });
    await writeFile(path.join(root, "schemas", "user.json"), "{}\n");
    await writeFile(path.join(root, "src", "generated", "user.ts"), "export {};\n");

    const findings = (await generatedFilesRule.evaluate({
      repositoryRoot: root,
      changeSet: { files: [{ path: "schemas/user.json", kind: "modified" }] },
      options: generatedFilesRule.validateOptions({
        groups: [
          {
            inputs: ["schemas/**/*.json"],
            outputs: ["src/generated/**"],
          },
        ],
      }),
      severity: "error",
      analysis: { files: [] },
    } satisfies RuleContext)) as Finding[];

    expect(findings).toHaveLength(1);
    expect(findings[0]?.message).toMatch(/matching generated output/);
  });

  it("passes when an input change includes a generated output", async () => {
    const root = await tempRoot();
    await mkdir(path.join(root, "schemas"), { recursive: true });
    await mkdir(path.join(root, "src", "generated"), { recursive: true });
    await writeFile(path.join(root, "schemas", "user.json"), "{}\n");
    await writeFile(path.join(root, "src", "generated", "user.ts"), "export {};\n");

    const findings = (await generatedFilesRule.evaluate({
      repositoryRoot: root,
      changeSet: {
        files: [
          { path: "schemas/user.json", kind: "modified" },
          { path: "src/generated/user.ts", kind: "modified" },
        ],
      },
      options: generatedFilesRule.validateOptions({
        groups: [
          {
            inputs: ["schemas/**/*.json"],
            outputs: ["src/generated/**"],
          },
        ],
      }),
      severity: "error",
      analysis: { files: [] },
    } satisfies RuleContext)) as Finding[];

    expect(findings).toEqual([]);
  });

  it("requires the stamp in the change set when configured", async () => {
    const root = await tempRoot();
    await mkdir(path.join(root, "schemas"), { recursive: true });
    await mkdir(path.join(root, "src", "generated"), { recursive: true });
    await writeFile(path.join(root, "schemas", "user.json"), "{}\n");
    await writeFile(path.join(root, "src", "generated", "user.ts"), "export {};\n");
    const group = {
      inputs: ["schemas/**/*.json"],
      outputs: ["src/generated/**"],
      stamp: "src/generated/.axiomlet-stamp",
    };
    const stamp = await computeGeneratedStampContents(root, group);
    await writeFile(path.join(root, "src", "generated", ".axiomlet-stamp"), stamp);

    const findings = (await generatedFilesRule.evaluate({
      repositoryRoot: root,
      changeSet: {
        files: [
          { path: "schemas/user.json", kind: "modified" },
          { path: "src/generated/user.ts", kind: "modified" },
        ],
      },
      options: generatedFilesRule.validateOptions({ groups: [group] }),
      severity: "error",
      analysis: { files: [] },
    } satisfies RuleContext)) as Finding[];

    expect(findings.some((f) => f.message.includes("require stamp"))).toBe(true);
  });

  it("flags a stale stamp against current inputs and outputs", async () => {
    const root = await tempRoot();
    await mkdir(path.join(root, "schemas"), { recursive: true });
    await mkdir(path.join(root, "src", "generated"), { recursive: true });
    await writeFile(path.join(root, "schemas", "user.json"), "{}\n");
    await writeFile(path.join(root, "src", "generated", "user.ts"), "export {};\n");
    await writeFile(
      path.join(root, "src", "generated", ".axiomlet-stamp"),
      "axiomlet-generated-stamp 1\n" + "0".repeat(64) + "\n",
    );

    const findings = (await generatedFilesRule.evaluate({
      repositoryRoot: root,
      changeSet: {
        files: [
          { path: "schemas/user.json", kind: "modified" },
          { path: "src/generated/user.ts", kind: "modified" },
          { path: "src/generated/.axiomlet-stamp", kind: "modified" },
        ],
      },
      options: generatedFilesRule.validateOptions({
        groups: [
          {
            inputs: ["schemas/**/*.json"],
            outputs: ["src/generated/**"],
            stamp: "src/generated/.axiomlet-stamp",
          },
        ],
      }),
      severity: "error",
      analysis: { files: [] },
    } satisfies RuleContext)) as Finding[];

    expect(findings.some((f) => f.message.includes("does not match"))).toBe(true);
  });

  it("passes when stamp matches regenerated outputs", async () => {
    const root = await tempRoot();
    await mkdir(path.join(root, "schemas"), { recursive: true });
    await mkdir(path.join(root, "src", "generated"), { recursive: true });
    await writeFile(path.join(root, "schemas", "user.json"), '{"ok":true}\n');
    await writeFile(path.join(root, "src", "generated", "user.ts"), "export const ok = true;\n");
    const group = {
      inputs: ["schemas/**/*.json"],
      outputs: ["src/generated/**"],
      stamp: "src/generated/.axiomlet-stamp",
    };
    const stamp = await computeGeneratedStampContents(root, group);
    await writeFile(path.join(root, "src", "generated", ".axiomlet-stamp"), stamp);

    const findings = (await generatedFilesRule.evaluate({
      repositoryRoot: root,
      changeSet: {
        files: [
          { path: "schemas/user.json", kind: "modified" },
          { path: "src/generated/user.ts", kind: "modified" },
          { path: "src/generated/.axiomlet-stamp", kind: "modified" },
        ],
      },
      options: generatedFilesRule.validateOptions({ groups: [group] }),
      severity: "error",
      analysis: { files: [] },
    } satisfies RuleContext)) as Finding[];

    expect(findings).toEqual([]);
  });
});
