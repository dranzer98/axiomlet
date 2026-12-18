import { describe, expect, it } from "vitest";
import { EXIT_SUCCESS, EXIT_VIOLATIONS } from "../../src/cli/index.js";
import { runCli } from "../../src/cli/index.js";
import { commitAll, createTempRepo, gitMutate, writeRepoFile } from "../git/temp-repo.js";

describe("baseline legacy violations", () => {
  it("keeps baselined companion findings quiet while failing on new ones", async () => {
    const { root } = await createTempRepo();
    await writeRepoFile(
      root,
      ".axiomlet.yml",
      `version: 1
baseline: .axiomlet-baseline.json
rules:
  required-files:
    severity: error
    options:
      requirements:
        - when: "src/**/*.ts"
          require:
            - "docs/API.md"
`,
    );
    await writeRepoFile(root, "src/legacy.ts", "export const legacy = 1;\n");
    await commitAll(root, "base");

    await writeRepoFile(root, "src/legacy.ts", "export const legacy = 2;\n");
    const update = await runCli(["baseline", "update"], { cwd: root });
    expect(update.exitCode).toBe(EXIT_SUCCESS);
    expect(update.stdout).toMatch(/Updated baseline/);

    const quiet = await runCli(["check"], { cwd: root });
    expect(quiet.exitCode).toBe(EXIT_SUCCESS);
    expect(quiet.stdout).toMatch(/Baselined:/);

    await writeRepoFile(root, "src/fresh.ts", "export const fresh = 1;\n");
    const failing = await runCli(["check", "--format", "json"], { cwd: root });
    expect(failing.exitCode).toBe(EXIT_VIOLATIONS);
    const json = JSON.parse(failing.stdout) as {
      findings: Array<{ filePath: string }>;
    };
    expect(json.findings.some((f) => f.filePath === "src/fresh.ts")).toBe(true);
    expect(json.findings.some((f) => f.filePath === "src/legacy.ts")).toBe(false);
  });

  it("does not let a rename silently inherit an unrelated baseline entry", async () => {
    const { root } = await createTempRepo();
    await writeRepoFile(
      root,
      ".axiomlet.yml",
      `version: 1
baseline: .axiomlet-baseline.json
rules:
  protected-paths:
    severity: error
    options:
      paths:
        - "src/generated/**"
`,
    );
    await writeRepoFile(root, "src/generated/old.ts", "export {};\n");
    await commitAll(root, "base");

    await writeRepoFile(root, "src/generated/old.ts", "export const x = 1;\n");
    const update = await runCli(["baseline", "update"], { cwd: root });
    expect(update.exitCode).toBe(EXIT_SUCCESS);

    await commitAll(root, "legacy change baselined");
    await gitMutate(root, ["mv", "src/generated/old.ts", "src/generated/new.ts"]);
    const renamed = await runCli(["check", "--staged", "--format", "json"], { cwd: root });
    expect(renamed.exitCode).toBe(EXIT_VIOLATIONS);
    const json = JSON.parse(renamed.stdout) as {
      findings: Array<{ filePath: string }>;
    };
    expect(json.findings.some((f) => f.filePath === "src/generated/new.ts")).toBe(true);
  });
});
