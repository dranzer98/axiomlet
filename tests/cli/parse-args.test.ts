import { describe, expect, it } from "vitest";
import { parseArgs } from "../../src/cli/parse-args.js";

describe("parseArgs", () => {
  it("parses check with --staged and --base", () => {
    expect(parseArgs(["check", "--staged"])).toMatchObject({
      command: "check",
      flags: { staged: true, base: undefined },
    });
    expect(parseArgs(["check", "--base", "main"])).toMatchObject({
      command: "check",
      flags: { staged: false, base: "main" },
    });
    expect(parseArgs(["check", "--base=origin/main"])).toMatchObject({
      flags: { base: "origin/main" },
    });
    expect(parseArgs(["check", "--base", "main", "--policy-ref", "HEAD"])).toMatchObject({
      flags: { base: "main", policyRef: "HEAD" },
    });
    expect(parseArgs(["check", "--config", "/trusted/.axiomlet.yml"])).toMatchObject({
      flags: { configPath: "/trusted/.axiomlet.yml" },
    });
    expect(parseArgs(["check", "--config=policy.yml"])).toMatchObject({
      flags: { configPath: "policy.yml" },
    });
  });

  it("parses --format and --severity", () => {
    expect(parseArgs(["check", "--format", "json"])).toMatchObject({
      flags: { format: "json" },
    });
    expect(parseArgs(["check", "--format=sarif"])).toMatchObject({
      flags: { format: "sarif" },
    });
    expect(parseArgs(["check", "--format=annotations"])).toMatchObject({
      flags: { format: "annotations" },
    });
    expect(parseArgs(["check", "--format=markdown"])).toMatchObject({
      flags: { format: "markdown" },
    });
    expect(parseArgs(["check", "--format=human", "--severity=warning"])).toMatchObject({
      flags: { format: "human", severity: "warning" },
    });
    expect(parseArgs(["init", "--force"])).toMatchObject({
      command: "init",
      flags: { force: true },
    });
  });

  it("records missing values and unknown flags", () => {
    expect(parseArgs(["check", "--base"]).unknownFlags).toContain("--base (missing value)");
    expect(parseArgs(["check", "--policy-ref"]).unknownFlags).toContain(
      "--policy-ref (missing value)",
    );
    expect(parseArgs(["check", "--config"]).unknownFlags).toContain("--config (missing value)");
    expect(parseArgs(["check", "--wat"]).unknownFlags).toContain("--wat");
    expect(parseArgs(["check", "--format"]).unknownFlags).toContain("--format (missing value)");
    expect(parseArgs(["check", "--format", "xml"]).unknownFlags[0]).toMatch(/invalid value "xml"/);
  });

  it("parses help and version flags", () => {
    expect(parseArgs(["--help"]).flags.help).toBe(true);
    expect(parseArgs(["-V"]).flags.version).toBe(true);
    expect(parseArgs(["version"]).command).toBe("version");
  });

  it("parses baseline flags and the baseline command", () => {
    expect(parseArgs(["check", "--baseline"])).toMatchObject({
      flags: { baselinePath: "" },
    });
    expect(parseArgs(["check", "--baseline", "custom.json"])).toMatchObject({
      flags: { baselinePath: "custom.json" },
    });
    expect(parseArgs(["check", "--update-baseline=out.json", "--no-baseline"])).toMatchObject({
      flags: { updateBaselinePath: "out.json", noBaseline: true },
    });
    expect(parseArgs(["check", "--profile", "strict"])).toMatchObject({
      flags: { profiles: ["strict"] },
    });
    expect(parseArgs(["check", "--profile=strict,ci", "--profile", "extra"])).toMatchObject({
      flags: { profiles: ["strict", "ci", "extra"] },
    });
    expect(parseArgs(["baseline", "update", "--output", "b.json"])).toMatchObject({
      command: "baseline",
      positionals: ["update"],
      flags: { output: "b.json" },
    });
    expect(parseArgs(["check", "--allow-package-extensions"])).toMatchObject({
      flags: { allowPackageExtensions: true },
    });
  });
});
