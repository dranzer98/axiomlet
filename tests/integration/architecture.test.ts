import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { EXIT_ERROR, EXIT_SUCCESS } from "../../src/cli/exit-codes.js";
import { runCli } from "../../src/cli/run.js";
import { commitAll, createTempRepo, writeRepoFile } from "../git/temp-repo.js";

describe("axiomlet architecture integration", () => {
  it("reports edges for the change set as human and json", async () => {
    const { root } = await createTempRepo();
    await writeFile(
      path.join(root, ".axiomlet.yml"),
      [
        "version: 1",
        "rules:",
        "  architecture-boundaries:",
        "    options:",
        "      layers:",
        "        - name: app",
        "          paths:",
        "            - src/**",
        "          mayImport:",
        "            - app",
        "",
      ].join("\n"),
      "utf8",
    );
    await mkdir(path.join(root, "src"), { recursive: true });
    await writeRepoFile(root, "src/a.ts", "export const a = 1;\n");
    await commitAll(root, "base");

    await writeRepoFile(root, "src/b.ts", 'import { a } from "./a.js";\nexport const b = a;\n');

    const human = await runCli(["architecture"], { cwd: root });
    expect(human.exitCode).toBe(EXIT_SUCCESS);
    expect(human.stdout).toMatch(/Architecture report/);
    expect(human.stdout).toMatch(/src\/b\.ts -> src\/a\.ts/);

    const json = await runCli(["architecture", "--format", "json"], { cwd: root });
    expect(json.exitCode).toBe(EXIT_SUCCESS);
    const payload = JSON.parse(json.stdout) as {
      edges: Array<{ from: string; to: string }>;
      groups: Array<{ kind: string; name: string }>;
    };
    expect(payload.edges.some((edge) => edge.from === "src/b.ts" && edge.to === "src/a.ts")).toBe(
      true,
    );
    expect(payload.groups.some((group) => group.kind === "layer" && group.name === "app")).toBe(
      true,
    );
  });

  it("rejects sarif format for architecture", async () => {
    const { root } = await createTempRepo();
    await writeFile(path.join(root, ".axiomlet.yml"), "version: 1\nrules: {}\n", "utf8");
    await commitAll(root, "config");
    const result = await runCli(["architecture", "--format", "sarif"], { cwd: root });
    expect(result.exitCode).toBe(EXIT_ERROR);
    expect(result.stderr).toMatch(/sarif/i);
  });
});
