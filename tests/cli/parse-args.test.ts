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
      command: "check",
      flags: { base: "origin/main" },
    });
  });

  it("records missing --base value and unknown flags", () => {
    expect(parseArgs(["check", "--base"]).unknownFlags).toContain("--base (missing value)");
    expect(parseArgs(["check", "--wat"]).unknownFlags).toContain("--wat");
  });

  it("parses help and version flags", () => {
    expect(parseArgs(["--help"]).flags.help).toBe(true);
    expect(parseArgs(["-V"]).flags.version).toBe(true);
    expect(parseArgs(["version"]).command).toBe("version");
  });
});
