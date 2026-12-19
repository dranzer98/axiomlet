import { describe, expect, it } from "vitest";
import { EXIT_VIOLATIONS } from "../../src/cli/exit-codes.js";
import { runCli } from "../../src/cli/index.js";
import { commitAll, createTempRepo, writeRepoFile } from "../git/temp-repo.js";

const DOMAIN = ["using Infra;", "namespace Domain;", "public class User {}", ""].join("\n");
const INFRA = ["namespace Infra;", "public class Db {}", ""].join("\n");

describe("C# namespace-only usings in policy rules", () => {
  it("architecture-boundaries sees using Infra; when the namespace maps to project source", async () => {
    const { root } = await createTempRepo();
    await writeRepoFile(
      root,
      ".axiomlet.yml",
      [
        "version: 1",
        "rules:",
        "  architecture-boundaries:",
        "    severity: error",
        "    options:",
        "      layers:",
        "        - name: domain",
        "          paths:",
        "            - src/Domain/**",
        "          mayImport:",
        "            - domain",
        "        - name: infra",
        "          paths:",
        "            - src/Infra/**",
        "          mayImport:",
        "            - domain",
        "            - infra",
        "",
      ].join("\n"),
    );
    await writeRepoFile(root, "src/Infra/Db.cs", INFRA);
    await commitAll(root, "base");
    await writeRepoFile(root, "src/Domain/User.cs", DOMAIN);

    const result = await runCli(["check", "--format", "json"], { cwd: root });
    expect(result.exitCode).toBe(EXIT_VIOLATIONS);
    const json = JSON.parse(result.stdout) as { findings: Array<{ ruleId: string }> };
    expect(json.findings.some((finding) => finding.ruleId === "architecture-boundaries")).toBe(
      true,
    );
  });

  it("package-boundaries sees using Infra; when the namespace maps to project source", async () => {
    const { root } = await createTempRepo();
    await writeRepoFile(
      root,
      ".axiomlet.yml",
      [
        "version: 1",
        "rules:",
        "  package-boundaries:",
        "    severity: error",
        "    options:",
        "      packages:",
        "        - name: domain",
        "          paths:",
        "            - src/Domain/**",
        "          mayImport:",
        "            - domain",
        "        - name: infra",
        "          paths:",
        "            - src/Infra/**",
        "          mayImport:",
        "            - domain",
        "            - infra",
        "",
      ].join("\n"),
    );
    await writeRepoFile(root, "src/Infra/Db.cs", INFRA);
    await commitAll(root, "base");
    await writeRepoFile(root, "src/Domain/User.cs", DOMAIN);

    const result = await runCli(["check", "--format", "json"], { cwd: root });
    expect(result.exitCode).toBe(EXIT_VIOLATIONS);
    const json = JSON.parse(result.stdout) as { findings: Array<{ ruleId: string }> };
    expect(json.findings.some((finding) => finding.ruleId === "package-boundaries")).toBe(true);
  });

  it("no-forbidden-imports sees using Infra; via the resolved project path", async () => {
    const { root } = await createTempRepo();
    await writeRepoFile(
      root,
      ".axiomlet.yml",
      [
        "version: 1",
        "rules:",
        "  no-forbidden-imports:",
        "    severity: error",
        "    options:",
        "      forbidden:",
        "        - src/Infra/**",
        "",
      ].join("\n"),
    );
    await writeRepoFile(root, "src/Infra/Db.cs", INFRA);
    await commitAll(root, "base");
    await writeRepoFile(root, "src/Domain/User.cs", DOMAIN);

    const result = await runCli(["check", "--format", "json"], { cwd: root });
    expect(result.exitCode).toBe(EXIT_VIOLATIONS);
    const json = JSON.parse(result.stdout) as { findings: Array<{ ruleId: string }> };
    expect(json.findings.some((finding) => finding.ruleId === "no-forbidden-imports")).toBe(true);
  });
});
