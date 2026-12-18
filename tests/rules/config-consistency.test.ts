import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import type { Finding, RuleContext } from "../../src/index.js";
import {
  canonicalizeConfigValue,
  configConsistencyRule,
  getJsonPathValue,
} from "../../src/rules/index.js";

async function tempRoot(): Promise<string> {
  return mkdtemp(path.join(os.tmpdir(), "axiomlet-config-consistency-"));
}

describe("config-consistency helpers", () => {
  it("reads dotted json paths", () => {
    expect(getJsonPathValue({ engines: { node: ">=20" } }, "engines.node")).toBe(">=20");
    expect(canonicalizeConfigValue({ a: 1 })).toBe('{"a":1}');
  });
});

describe("config-consistency", () => {
  it("validates groups", () => {
    expect(() => configConsistencyRule.validateOptions({})).toThrow(/groups/);
  });

  it("flags divergent sameValue fields", async () => {
    const root = await tempRoot();
    await mkdir(path.join(root, "packages", "a"), { recursive: true });
    await writeFile(path.join(root, "package.json"), JSON.stringify({ engines: { node: ">=20" } }));
    await writeFile(
      path.join(root, "packages", "a", "package.json"),
      JSON.stringify({ engines: { node: ">=18" } }),
    );

    const findings = (await configConsistencyRule.evaluate({
      repositoryRoot: root,
      changeSet: { files: [{ path: "package.json", kind: "modified" }] },
      options: configConsistencyRule.validateOptions({
        groups: [
          {
            type: "sameValue",
            files: ["package.json", "packages/*/package.json"],
            jsonPath: "engines.node",
          },
        ],
      }),
      severity: "error",
      analysis: { files: [] },
    } satisfies RuleContext)) as Finding[];

    expect(findings).toHaveLength(1);
    expect(findings[0]?.message).toMatch(/engines\.node/);
  });

  it("requires companion files in the change set", async () => {
    const root = await tempRoot();
    await writeFile(path.join(root, "package.json"), "{}\n");
    await writeFile(path.join(root, "pnpm-lock.yaml"), "lockfileVersion: '9.0'\n");

    const findings = (await configConsistencyRule.evaluate({
      repositoryRoot: root,
      changeSet: { files: [{ path: "package.json", kind: "modified" }] },
      options: configConsistencyRule.validateOptions({
        groups: [
          {
            type: "companions",
            when: ["package.json", "packages/*/package.json"],
            require: ["pnpm-lock.yaml"],
          },
        ],
      }),
      severity: "error",
      analysis: { files: [] },
    } satisfies RuleContext)) as Finding[];

    expect(findings).toHaveLength(1);
    expect(findings[0]?.message).toMatch(/pnpm-lock\.yaml/);
  });

  it("passes aligned values and companions", async () => {
    const root = await tempRoot();
    await mkdir(path.join(root, "packages", "a"), { recursive: true });
    await writeFile(path.join(root, "package.json"), JSON.stringify({ engines: { node: ">=20" } }));
    await writeFile(
      path.join(root, "packages", "a", "package.json"),
      JSON.stringify({ engines: { node: ">=20" } }),
    );
    await writeFile(path.join(root, "pnpm-lock.yaml"), "lockfileVersion: '9.0'\n");

    const findings = (await configConsistencyRule.evaluate({
      repositoryRoot: root,
      changeSet: {
        files: [
          { path: "package.json", kind: "modified" },
          { path: "pnpm-lock.yaml", kind: "modified" },
        ],
      },
      options: configConsistencyRule.validateOptions({
        groups: [
          {
            type: "sameValue",
            files: ["package.json", "packages/*/package.json"],
            jsonPath: "engines.node",
          },
          {
            type: "companions",
            when: ["package.json"],
            require: ["pnpm-lock.yaml"],
          },
        ],
      }),
      severity: "error",
      analysis: { files: [] },
    } satisfies RuleContext)) as Finding[];

    expect(findings).toEqual([]);
  });
});
