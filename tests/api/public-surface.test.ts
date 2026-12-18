import { describe, expect, it } from "vitest";
import {
  EXIT_ERROR,
  EXIT_SUCCESS,
  EXIT_VIOLATIONS,
  PLUGIN_API_VERSION,
  REPORT_FORMATS,
  SUPPORTED_CONFIG_VERSION,
  applyConfiguredPacks,
  createPolicyEngine,
  defaultPolicyEngine,
  getBuiltinRule,
  getReporter,
  listBuiltinRules,
  loadConfig,
  parseArgs,
  runCli,
  validateRawConfig,
} from "../../src/index.js";
import { PACKAGE_VERSION } from "../../src/cli/package-meta.js";

describe("public package API surface", () => {
  it("pins config and plugin API versions at 1", () => {
    expect(SUPPORTED_CONFIG_VERSION).toBe(1);
    expect(PLUGIN_API_VERSION).toBe(1);
  });

  it("exposes package version matching package.json readiness", () => {
    expect(PACKAGE_VERSION).toBe("0.2.0");
  });

  it("keeps core engine, config, packs, rules, reporters, and CLI helpers importable", () => {
    expect(typeof createPolicyEngine).toBe("function");
    expect(typeof defaultPolicyEngine.check).toBe("function");
    expect(typeof loadConfig).toBe("function");
    expect(typeof validateRawConfig).toBe("function");
    expect(typeof applyConfiguredPacks).toBe("function");
    expect(typeof listBuiltinRules).toBe("function");
    expect(typeof getBuiltinRule).toBe("function");
    expect(typeof getReporter).toBe("function");
    expect(REPORT_FORMATS).toContain("json");
    expect(REPORT_FORMATS).toContain("annotations");
    expect(REPORT_FORMATS).toContain("markdown");
    expect(typeof parseArgs).toBe("function");
    expect(typeof runCli).toBe("function");
    expect(EXIT_SUCCESS).toBe(0);
    expect(EXIT_VIOLATIONS).toBe(1);
    expect(EXIT_ERROR).toBe(2);
  });

  it("lists governance and architecture builtin rules", () => {
    const ids = listBuiltinRules().map((rule) => rule.id);
    expect(ids).toContain("commit-message");
    expect(ids).toContain("package-boundaries");
    expect(ids).toContain("architecture-boundaries");
    expect(ids).toContain("changelog-required");
    expect(getBuiltinRule("commit-message")?.id).toBe("commit-message");
  });
});
