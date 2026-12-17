import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import type { Finding, RuleContext } from "../../src/index.js";
import { requiredFilesRule } from "../../src/rules/index.js";

async function tempRoot(): Promise<string> {
  return mkdtemp(path.join(os.tmpdir(), "axiomlet-required-files-"));
}

describe("required-files", () => {
  it("validates options", () => {
    expect(() => requiredFilesRule.validateOptions({})).toThrow(/requirements/);
    expect(() =>
      requiredFilesRule.validateOptions({
        requirements: [{ when: "src/**", require: [] }],
      }),
    ).toThrow(/non-empty/);
  });

  it("requires literal companion files for matching changes", async () => {
    const root = await tempRoot();
    await mkdir(path.join(root, "src"), { recursive: true });
    await writeFile(path.join(root, "src", "a.ts"), "export {};\n");

    const findings = (await requiredFilesRule.evaluate({
      repositoryRoot: root,
      changeSet: { files: [{ path: "src/a.ts", kind: "added" }] },
      options: requiredFilesRule.validateOptions({
        requirements: [{ when: "src/**/*.ts", require: ["docs/API.md"] }],
      }),
      severity: "error",
      analysis: { files: [] },
    } satisfies RuleContext)) as Finding[];

    expect(findings).toHaveLength(1);
    expect(findings[0]?.message).toMatch(/docs\/API\.md/);
  });

  it("supports glob-mapped required paths", async () => {
    const root = await tempRoot();
    await mkdir(path.join(root, "packages", "app", "src"), { recursive: true });
    await writeFile(path.join(root, "packages", "app", "src", "main.ts"), "export {};\n");
    await writeFile(path.join(root, "packages", "app", "README.md"), "# app\n");

    const findings = (await requiredFilesRule.evaluate({
      repositoryRoot: root,
      changeSet: { files: [{ path: "packages/app/src/main.ts", kind: "modified" }] },
      options: requiredFilesRule.validateOptions({
        requirements: [
          {
            when: "packages/*/src/**",
            require: ["packages/*/README.md"],
          },
        ],
      }),
      severity: "error",
      analysis: { files: [] },
    } satisfies RuleContext)) as Finding[];

    expect(findings).toHaveLength(0);
  });
});
