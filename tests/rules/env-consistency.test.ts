import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import type { Finding, RuleContext } from "../../src/index.js";
import {
  envConsistencyRule,
  extractEnvKeysFromSource,
  parseDeclaredEnvKeys,
} from "../../src/rules/index.js";

async function tempRoot(): Promise<string> {
  return mkdtemp(path.join(os.tmpdir(), "axiomlet-env-consistency-"));
}

describe("env-consistency helpers", () => {
  it("parses dotenv keys", () => {
    expect(
      parseDeclaredEnvKeys(["# comment", "FOO=1", "export BAR=two", "", "BAZ="].join("\n")),
    ).toEqual(["BAR", "BAZ", "FOO"]);
  });

  it("extracts env keys from common source forms", () => {
    const keys = extractEnvKeysFromSource(
      [
        "const a = process.env.API_KEY;",
        "const b = process.env['DB_URL'];",
        "const c = import.meta.env.VITE_APP;",
        "os.getenv('PY_SECRET')",
        'os.Getenv("GO_TOKEN")',
        "{{ secrets.GH_TOKEN }}",
      ].join("\n"),
    );
    expect(keys).toEqual(["API_KEY", "DB_URL", "GH_TOKEN", "GO_TOKEN", "PY_SECRET", "VITE_APP"]);
  });
});

describe("env-consistency", () => {
  it("validates declared", () => {
    expect(() => envConsistencyRule.validateOptions({})).toThrow(/declared/);
  });

  it("flags undeclared env usage in changed sources", async () => {
    const root = await tempRoot();
    await mkdir(path.join(root, "src"), { recursive: true });
    await writeFile(path.join(root, ".env.example"), "KNOWN=1\n");
    await writeFile(
      path.join(root, "src", "app.ts"),
      "export const key = process.env.MISSING_KEY;\n",
    );

    const findings = (await envConsistencyRule.evaluate({
      repositoryRoot: root,
      changeSet: { files: [{ path: "src/app.ts", kind: "modified" }] },
      options: envConsistencyRule.validateOptions({
        declared: [".env.example"],
        sources: ["src/**/*.ts"],
      }),
      severity: "error",
      analysis: { files: [] },
    } satisfies RuleContext)) as Finding[];

    expect(findings).toHaveLength(1);
    expect(findings[0]?.message).toMatch(/MISSING_KEY/);
  });

  it("passes when used keys are declared", async () => {
    const root = await tempRoot();
    await mkdir(path.join(root, "src"), { recursive: true });
    await writeFile(path.join(root, ".env.example"), "API_KEY=replace-me\n");
    await writeFile(path.join(root, "src", "app.ts"), "export const key = process.env.API_KEY;\n");

    const findings = (await envConsistencyRule.evaluate({
      repositoryRoot: root,
      changeSet: { files: [{ path: "src/app.ts", kind: "modified" }] },
      options: envConsistencyRule.validateOptions({
        declared: [".env.example"],
        sources: ["src/**/*.ts"],
        ignore: ["NODE_ENV"],
      }),
      severity: "error",
      analysis: { files: [] },
    } satisfies RuleContext)) as Finding[];

    expect(findings).toEqual([]);
  });

  it("respects ignore list", async () => {
    const root = await tempRoot();
    await mkdir(path.join(root, "src"), { recursive: true });
    await writeFile(path.join(root, ".env.example"), "API_KEY=1\n");
    await writeFile(path.join(root, "src", "app.ts"), "export const n = process.env.NODE_ENV;\n");

    const findings = (await envConsistencyRule.evaluate({
      repositoryRoot: root,
      changeSet: { files: [{ path: "src/app.ts", kind: "modified" }] },
      options: envConsistencyRule.validateOptions({
        declared: [".env.example"],
        sources: ["src/**/*.ts"],
        ignore: ["NODE_ENV"],
      }),
      severity: "error",
      analysis: { files: [] },
    } satisfies RuleContext)) as Finding[];

    expect(findings).toEqual([]);
  });
});
