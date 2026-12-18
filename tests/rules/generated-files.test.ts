import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import type { Finding, RuleContext } from "../../src/index.js";
import { createFileContentProvider } from "../../src/git/content.js";
import { computeGeneratedStampContents, generatedFilesRule } from "../../src/rules/index.js";
import { commitAll, createTempRepo, gitMutate, writeRepoFile } from "../git/temp-repo.js";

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

  it("validates stamps against the staged snapshot, not dirty working-tree bytes", async () => {
    const { root } = await createTempRepo();
    await writeRepoFile(root, "schemas/user.json", '{"ok":true}\n');
    await writeRepoFile(root, "src/generated/user.ts", "export const ok = true;\n");
    const group = {
      inputs: ["schemas/**/*.json"],
      outputs: ["src/generated/**"],
      stamp: "src/generated/.axiomlet-stamp",
    };
    const stamp = await computeGeneratedStampContents(root, group);
    await writeRepoFile(root, "src/generated/.axiomlet-stamp", stamp);
    await commitAll(root, "base");

    await writeRepoFile(root, "schemas/user.json", '{"ok":false}\n');
    await writeRepoFile(root, "src/generated/user.ts", "export const ok = false;\n");
    const nextStamp = await computeGeneratedStampContents(root, group);
    await writeRepoFile(root, "src/generated/.axiomlet-stamp", nextStamp);
    await gitMutate(root, [
      "add",
      "schemas/user.json",
      "src/generated/user.ts",
      "src/generated/.axiomlet-stamp",
    ]);

    await writeRepoFile(root, "src/generated/user.ts", 'export const ok = "dirty";\n');
    await writeRepoFile(
      root,
      "src/generated/.axiomlet-stamp",
      "axiomlet-generated-stamp 1\n" + "0".repeat(64) + "\n",
    );

    const stagedContent = createFileContentProvider({
      repositoryRoot: root,
      changeSet: { staged: true },
    });
    const options = generatedFilesRule.validateOptions({ groups: [group] });
    const changeSet = {
      files: [
        { path: "schemas/user.json", kind: "modified" as const },
        { path: "src/generated/user.ts", kind: "modified" as const },
        { path: "src/generated/.axiomlet-stamp", kind: "modified" as const },
      ],
      staged: true,
    };

    const stagedFindings = (await generatedFilesRule.evaluate({
      repositoryRoot: root,
      changeSet,
      options,
      severity: "error",
      analysis: { files: [] },
      content: stagedContent,
    } satisfies RuleContext)) as Finding[];
    expect(stagedFindings).toEqual([]);

    const workingFindings = (await generatedFilesRule.evaluate({
      repositoryRoot: root,
      changeSet: { files: changeSet.files },
      options,
      severity: "error",
      analysis: { files: [] },
    } satisfies RuleContext)) as Finding[];
    expect(workingFindings.some((f) => f.message.includes("does not match"))).toBe(true);
  });
});
