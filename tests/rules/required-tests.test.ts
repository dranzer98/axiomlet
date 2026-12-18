import { mkdtemp, writeFile, mkdir } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import type { RuleContext } from "../../src/index.js";
import { requiredTestsRule } from "../../src/rules/index.js";

describe("required-tests", () => {
  it("requires mapped test files for changed sources", async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), "axiomlet-req-tests-"));
    await mkdir(path.join(root, "src"), { recursive: true });
    await mkdir(path.join(root, "tests"), { recursive: true });
    await writeFile(path.join(root, "src", "a.ts"), "export {}\n");
    await writeFile(path.join(root, "src", "b.ts"), "export {}\n");
    await writeFile(path.join(root, "tests", "b.test.ts"), "export {}\n");

    const options = requiredTestsRule.validateOptions({
      mappings: [{ source: "src/**/*.ts", test: "tests/**/*.test.ts" }],
    }) as { requireInChangeSet: boolean };
    expect(options.requireInChangeSet).toBe(false);
    const context: RuleContext = {
      repositoryRoot: root,
      changeSet: {
        files: [
          { path: "src/a.ts", kind: "modified" },
          { path: "src/b.ts", kind: "modified" },
          { path: "src/c.ts", kind: "deleted" },
        ],
      },
      options,
      severity: "error",
      analysis: { files: [] },
    };

    const findings = await requiredTestsRule.evaluate(context);
    expect(findings).toHaveLength(1);
    expect(findings[0]?.ruleId).toBe("required-tests");
    expect(findings[0]?.filePath).toBe("src/a.ts");
    expect(findings[0]?.message).toMatch(/tests\/a\.test\.ts/);
  });

  it("with requireInChangeSet, requires the mapped test in the change set", async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), "axiomlet-req-tests-cs-"));
    await mkdir(path.join(root, "src"), { recursive: true });
    await mkdir(path.join(root, "tests"), { recursive: true });
    await writeFile(path.join(root, "src", "a.ts"), "export {}\n");
    await writeFile(path.join(root, "src", "b.ts"), "export {}\n");
    await writeFile(path.join(root, "tests", "a.test.ts"), "export {}\n");
    await writeFile(path.join(root, "tests", "b.test.ts"), "export {}\n");

    const options = requiredTestsRule.validateOptions({
      mappings: [{ source: "src/**/*.ts", test: "tests/**/*.test.ts" }],
      requireInChangeSet: true,
    });
    const context: RuleContext = {
      repositoryRoot: root,
      changeSet: {
        files: [
          { path: "src/a.ts", kind: "modified" },
          { path: "src/b.ts", kind: "modified" },
          { path: "tests/b.test.ts", kind: "modified" },
        ],
      },
      options,
      severity: "error",
      analysis: { files: [] },
    };

    const findings = await requiredTestsRule.evaluate(context);
    expect(findings).toHaveLength(1);
    expect(findings[0]?.filePath).toBe("src/a.ts");
    expect(findings[0]?.message).toMatch(/same change set/);
  });

  it("rejects unknown options and non-boolean requireInChangeSet", () => {
    expect(() =>
      requiredTestsRule.validateOptions({
        mappings: [{ source: "src/**/*.ts", test: "tests/**/*.test.ts" }],
        extra: true,
      }),
    ).toThrow(/unknown option/);
    expect(() =>
      requiredTestsRule.validateOptions({
        mappings: [{ source: "src/**/*.ts", test: "tests/**/*.test.ts" }],
        requireInChangeSet: "yes",
      }),
    ).toThrow(/requireInChangeSet must be a boolean/);
  });
});
