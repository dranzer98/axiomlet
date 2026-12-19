import { writeFile } from "node:fs/promises";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { runCli } from "../../src/cli/index.js";
import { commitAll, createTempRepo, gitMutate, writeRepoFile } from "../git/temp-repo.js";

async function writeConfig(root: string, body: string): Promise<void> {
  await writeFile(path.join(root, ".axiomlet.yml"), body, "utf8");
}

describe("snapshot-aware content rules", () => {
  it("api-documentation --staged uses staged docs and sources, not dirty working-tree text", async () => {
    const { root } = await createTempRepo();
    await writeRepoFile(root, "src/index.ts", "export function runCli() {}\n");
    await writeRepoFile(root, "docs/api.md", "# API\n\nrunCli\n");
    await writeConfig(
      root,
      `version: 1
rules:
  api-documentation:
    severity: error
    options:
      surfaces:
        - sources: ["src/index.ts"]
          docs: ["docs/api.md"]
          requireDocsInChangeSet: false
`,
    );
    await commitAll(root, "base");

    await writeRepoFile(
      root,
      "src/index.ts",
      "export function runCli() {}\nexport function stagedOnly() {}\n",
    );
    await writeRepoFile(root, "docs/api.md", "# API\n\nrunCli\nstagedOnly\n");
    await gitMutate(root, ["add", "src/index.ts", "docs/api.md"]);
    await writeRepoFile(root, "docs/api.md", "# API\n\nrunCli\n");
    await writeRepoFile(root, "src/index.ts", "export function runCli() {}\n");

    const staged = await runCli(["check", "--staged", "--format", "json"], { cwd: root });
    expect(staged.exitCode).toBe(0);

    const working = await runCli(["check", "--format", "json"], { cwd: root });
    expect(working.exitCode).toBe(0);
  });

  it("api-documentation --staged still flags staged exports missing from staged docs", async () => {
    const { root } = await createTempRepo();
    await writeRepoFile(root, "src/index.ts", "export function runCli() {}\n");
    await writeRepoFile(root, "docs/api.md", "# API\n\nrunCli\n");
    await writeConfig(
      root,
      `version: 1
rules:
  api-documentation:
    severity: error
    options:
      surfaces:
        - sources: ["src/index.ts"]
          docs: ["docs/api.md"]
          requireDocsInChangeSet: false
`,
    );
    await commitAll(root, "base");

    await writeRepoFile(
      root,
      "src/index.ts",
      "export function runCli() {}\nexport function undocumented() {}\n",
    );
    await gitMutate(root, ["add", "src/index.ts"]);
    await writeRepoFile(root, "docs/api.md", "# API\n\nrunCli\nundocumented\n");
    await writeRepoFile(root, "src/index.ts", "export function runCli() {}\n");

    const staged = await runCli(["check", "--staged", "--format", "json"], { cwd: root });
    expect(staged.exitCode).toBe(1);
    const json = JSON.parse(staged.stdout) as { findings: Array<{ message: string }> };
    expect(json.findings.some((finding) => finding.message.includes("undocumented"))).toBe(true);
  });

  it("env-consistency --staged reads staged catalogs and sources", async () => {
    const { root } = await createTempRepo();
    await writeRepoFile(root, ".env.example", "API_KEY=\n");
    await writeRepoFile(root, "src/app.ts", "export const app = 1;\n");
    await writeConfig(
      root,
      `version: 1
rules:
  env-consistency:
    severity: error
    options:
      declared: [".env.example"]
      sources: ["src/**/*.ts"]
`,
    );
    await commitAll(root, "base");

    await writeRepoFile(root, "src/app.ts", "export const app = process.env.API_KEY;\n");
    await gitMutate(root, ["add", "src/app.ts"]);
    await writeRepoFile(root, ".env.example", "OTHER=\n");
    await writeRepoFile(root, "src/app.ts", "export const app = process.env.UNDECLARED;\n");

    const staged = await runCli(["check", "--staged", "--format", "json"], { cwd: root });
    expect(staged.exitCode).toBe(0);

    const working = await runCli(["check", "--format", "json"], { cwd: root });
    expect(working.exitCode).toBe(1);
  });

  it("config-consistency --base compares HEAD config values, not dirty working-tree files", async () => {
    const { root } = await createTempRepo();
    await writeRepoFile(root, "package.json", JSON.stringify({ engines: { node: ">=20" } }));
    await writeRepoFile(
      root,
      "packages/a/package.json",
      JSON.stringify({ engines: { node: ">=20" } }),
    );
    await writeConfig(
      root,
      `version: 1
rules:
  config-consistency:
    severity: error
    options:
      groups:
        - type: sameValue
          files: ["package.json", "packages/a/package.json"]
          jsonPath: engines.node
`,
    );
    await commitAll(root, "base");
    const baseSha = (await gitMutate(root, ["rev-parse", "HEAD"])).trim();

    await writeRepoFile(
      root,
      "packages/a/package.json",
      JSON.stringify({ name: "a", engines: { node: ">=20" } }),
    );
    await commitAll(root, "head");
    await writeRepoFile(
      root,
      "packages/a/package.json",
      JSON.stringify({ name: "a", engines: { node: ">=18" } }),
    );

    const base = await runCli(["check", "--base", baseSha, "--format", "json"], { cwd: root });
    expect(base.exitCode).toBe(0);

    const working = await runCli(["check", "--format", "json"], { cwd: root });
    expect(working.exitCode).toBe(1);
  });

  it("package-boundaries discover reads package.json names and directories from the snapshot", async () => {
    const { root } = await createTempRepo();
    await writeRepoFile(root, "packages/app/package.json", JSON.stringify({ name: "app" }));
    await writeRepoFile(root, "packages/lib/package.json", JSON.stringify({ name: "lib" }));
    await writeRepoFile(root, "packages/lib/src/index.ts", "export const lib = 1;\n");
    await writeRepoFile(
      root,
      "packages/app/src/main.ts",
      'import { lib } from "../../lib/src/index.js";\nexport const app = lib;\n',
    );
    await writeConfig(
      root,
      `version: 1
rules:
  package-boundaries:
    severity: error
    options:
      discover:
        - roots: ["packages/*"]
          nameFrom: packageJson
          mayImportSelf: true
`,
    );
    await commitAll(root, "base");

    await writeRepoFile(
      root,
      "packages/app/src/main.ts",
      'import { lib } from "../../lib/src/index.js";\nexport const app = lib + 1;\n',
    );
    await gitMutate(root, ["add", "packages/app/src/main.ts"]);
    await writeRepoFile(root, "packages/lib/package.json", JSON.stringify({ name: "hidden-lib" }));

    const staged = await runCli(["check", "--staged", "--format", "json"], { cwd: root });
    expect(staged.exitCode).toBe(1);
    const json = JSON.parse(staged.stdout) as { findings: Array<{ message: string }> };
    expect(json.findings.some((finding) => finding.message.includes('"lib"'))).toBe(true);
    expect(json.findings.some((finding) => finding.message.includes("hidden-lib"))).toBe(false);
  });

  it("tsconfig path maps on --staged follow the index, not dirty working-tree aliases", async () => {
    const { root } = await createTempRepo();
    await writeRepoFile(
      root,
      "tsconfig.json",
      JSON.stringify({
        compilerOptions: { baseUrl: ".", paths: { "@infra/*": ["src/infra/*"] } },
      }),
    );
    await writeRepoFile(root, "src/domain/user.ts", "export const user = 1;\n");
    await writeRepoFile(root, "src/infra/db.ts", "export const db = 1;\n");
    await writeConfig(
      root,
      `version: 1
rules:
  architecture-boundaries:
    severity: error
    options:
      layers:
        - name: domain
          paths: ["src/domain/**"]
          mayImport: [domain]
        - name: infra
          paths: ["src/infra/**"]
          mayImport: [infra]
`,
    );
    await commitAll(root, "base");

    await writeRepoFile(
      root,
      "src/domain/user.ts",
      'import { db } from "@infra/db.js";\nexport const user = db;\n',
    );
    await gitMutate(root, ["add", "src/domain/user.ts"]);
    await writeRepoFile(
      root,
      "tsconfig.json",
      JSON.stringify({
        compilerOptions: { baseUrl: ".", paths: {} },
      }),
    );

    const staged = await runCli(["check", "--staged", "--format", "json"], { cwd: root });
    expect(staged.exitCode).toBe(1);
    const json = JSON.parse(staged.stdout) as { findings: Array<{ ruleId: string }> };
    expect(json.findings.some((finding) => finding.ruleId === "architecture-boundaries")).toBe(
      true,
    );
  });

  it("tsconfig package extends from gitignored node_modules still resolve on --staged", async () => {
    const { root } = await createTempRepo();
    await writeRepoFile(root, ".gitignore", "node_modules/\n");
    await writeRepoFile(
      root,
      "node_modules/demo-tsconfig/tsconfig.json",
      JSON.stringify({
        compilerOptions: { baseUrl: ".", paths: { "@secret": ["src/secret.ts"] } },
      }),
    );
    await writeRepoFile(
      root,
      "tsconfig.json",
      JSON.stringify({
        extends: "demo-tsconfig/tsconfig.json",
        compilerOptions: { baseUrl: "." },
      }),
    );
    await writeRepoFile(root, "src/secret.ts", "export const secret = 1;\n");
    await writeRepoFile(root, "src/app.ts", "export const app = 1;\n");
    await writeConfig(
      root,
      `version: 1
rules:
  no-forbidden-imports:
    severity: error
    options:
      forbidden: ["src/secret.ts"]
`,
    );
    await commitAll(root, "base");
    await writeRepoFile(
      root,
      "src/app.ts",
      'import { secret } from "@secret";\nexport const app = secret;\n',
    );
    await gitMutate(root, ["add", "src/app.ts"]);

    const staged = await runCli(["check", "--staged", "--format", "json"], { cwd: root });
    expect(staged.exitCode).toBe(1);
    const json = JSON.parse(staged.stdout) as { findings: Array<{ ruleId: string }> };
    expect(json.findings.some((finding) => finding.ruleId === "no-forbidden-imports")).toBe(true);
  });

  it("resolves Go package imports and C# / Java source roots for architecture-boundaries", async () => {
    const { root } = await createTempRepo();
    await writeRepoFile(root, "src/domain/user.go", "package domain\n");
    await writeRepoFile(root, "src/infra/db.go", "package infra\n");
    await writeRepoFile(root, "src/Domain/User.cs", "namespace Domain { public class User {} }\n");
    await writeRepoFile(root, "src/Infra/Db.cs", "namespace Infra { public class Db {} }\n");
    await writeRepoFile(root, "src/domain/User.java", "package domain;\npublic class User {}\n");
    await writeRepoFile(root, "src/infra/Db.java", "package infra;\npublic class Db {}\n");
    await writeConfig(
      root,
      `version: 1
rules:
  architecture-boundaries:
    severity: error
    options:
      layers:
        - name: domain
          paths: ["src/domain/**", "src/Domain/**"]
          mayImport: [domain]
        - name: infra
          paths: ["src/infra/**", "src/Infra/**"]
          mayImport: [domain, infra]
`,
    );
    await commitAll(root, "base");

    await writeRepoFile(root, "src/domain/user.go", 'package domain\nimport "../infra"\n');
    await gitMutate(root, ["add", "src/domain/user.go"]);
    const goCheck = await runCli(["check", "--staged"], { cwd: root });
    expect(goCheck.exitCode).toBe(1);
    expect(goCheck.stdout).toContain("architecture-boundaries");

    await gitMutate(root, ["checkout", "--", "src/domain/user.go"]);
    await gitMutate(root, ["reset", "HEAD", "src/domain/user.go"]);
    await writeRepoFile(
      root,
      "src/Domain/User.cs",
      "using Infra.Db;\nnamespace Domain { public class User {} }\n",
    );
    await gitMutate(root, ["add", "src/Domain/User.cs"]);
    const csCheck = await runCli(["check", "--staged"], { cwd: root });
    expect(csCheck.exitCode).toBe(1);
    expect(csCheck.stdout).toContain("architecture-boundaries");

    await gitMutate(root, ["checkout", "--", "src/Domain/User.cs"]);
    await gitMutate(root, ["reset", "HEAD", "src/Domain/User.cs"]);
    await writeRepoFile(
      root,
      "src/domain/User.java",
      "package domain;\nimport infra.Db;\npublic class User {}\n",
    );
    await gitMutate(root, ["add", "src/domain/User.java"]);
    const javaCheck = await runCli(["check", "--staged"], { cwd: root });
    expect(javaCheck.exitCode).toBe(1);
    expect(javaCheck.stdout).toContain("architecture-boundaries");
  });

  it("runs cargo metadata against the staged snapshot, not a dirty working tree", async () => {
    const { root } = await createTempRepo();
    await writeRepoFile(
      root,
      "Cargo.toml",
      '[package]\nname = "demo"\nversion = "0.1.0"\nedition = "2021"\n',
    );
    await writeRepoFile(root, "src/lib.rs", "pub mod domain;\npub mod infra;\n");
    await writeRepoFile(root, "src/domain.rs", "pub fn id() -> i32 { 1 }\n");
    await writeRepoFile(root, "src/infra.rs", "pub fn db() -> i32 { 1 }\n");
    await writeConfig(
      root,
      `version: 1
rules:
  architecture-boundaries:
    severity: error
    options:
      layers:
        - name: domain
          paths: ["src/domain.rs"]
          mayImport: [domain]
        - name: infra
          paths: ["src/infra.rs"]
          mayImport: [domain, infra]
`,
    );
    await commitAll(root, "base");
    await writeRepoFile(
      root,
      "src/domain.rs",
      "use crate::infra;\npub fn id() -> i32 { infra::db() }\n",
    );
    await gitMutate(root, ["add", "src/domain.rs"]);
    await writeRepoFile(
      root,
      "Cargo.toml",
      '[package]\nname = "dirty"\nversion = "0.1.0"\nedition = "2021"\n',
    );

    const staged = await runCli(["check", "--staged"], { cwd: root });
    expect(staged.exitCode).toBe(1);
    expect(staged.stdout).toContain("architecture-boundaries");
  });
});
