import { mkdtemp, writeFile, mkdir } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import type { RuleContext } from "../../src/index.js";
import { requireTestsForChangesRule } from "../../src/rules/index.js";

describe("require-tests-for-changes", () => {
  it("requires mapped test files for changed sources", async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), "axiomlet-req-tests-"));
    await mkdir(path.join(root, "src"), { recursive: true });
    await mkdir(path.join(root, "tests"), { recursive: true });
    await writeFile(path.join(root, "src", "a.ts"), "export {}\n");
    await writeFile(path.join(root, "src", "b.ts"), "export {}\n");
    await writeFile(path.join(root, "tests", "b.test.ts"), "export {}\n");

    const options = requireTestsForChangesRule.validateOptions({
      mappings: [{ source: "src/**/*.ts", test: "tests/**/*.test.ts" }],
    });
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

    const findings = await requireTestsForChangesRule.evaluate(context);
    expect(findings).toHaveLength(1);
    expect(findings[0]?.filePath).toBe("src/a.ts");
    expect(findings[0]?.message).toMatch(/tests\/a\.test\.ts/);
  });
});
