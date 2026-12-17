import { describe, expect, it } from "vitest";
import {
  filterInlineSuppressions,
  parseInlineDirectives,
} from "../../src/adoption/inline-suppressions.js";
import type { Finding } from "../../src/core/types.js";
import { createTempRepo, writeRepoFile } from "../git/temp-repo.js";

describe("parseInlineDirectives", () => {
  it("parses next-line and line directives with required reasons", () => {
    const source = [
      "// axiomlet-disable-next-line no-forbidden-imports -- legacy SDK",
      'import _ from "lodash";',
      "const x = 1; // axiomlet-disable-line naming-conventions -- temporary name",
      "# axiomlet-disable-next-line ownership -- script exception",
      "/* axiomlet-disable-line protected-paths -- generated sync */",
      "",
    ].join("\n");

    const directives = parseInlineDirectives(source);
    expect(directives).toEqual([
      {
        commentLine: 1,
        kind: "next-line",
        ruleId: "no-forbidden-imports",
        reason: "legacy SDK",
      },
      {
        commentLine: 3,
        kind: "line",
        ruleId: "naming-conventions",
        reason: "temporary name",
      },
      {
        commentLine: 4,
        kind: "next-line",
        ruleId: "ownership",
        reason: "script exception",
      },
      {
        commentLine: 5,
        kind: "line",
        ruleId: "protected-paths",
        reason: "generated sync",
      },
    ]);
  });

  it("ignores directives without a reason after --", () => {
    expect(parseInlineDirectives("// axiomlet-disable-next-line no-forbidden-imports\n")).toEqual(
      [],
    );
    expect(
      parseInlineDirectives("// axiomlet-disable-next-line no-forbidden-imports --\n"),
    ).toEqual([]);
  });
});

describe("filterInlineSuppressions", () => {
  it("suppresses findings covered by next-line directives", async () => {
    const { root } = await createTempRepo();
    await writeRepoFile(
      root,
      "src/a.ts",
      [
        "// axiomlet-disable-next-line no-forbidden-imports -- vendor lock",
        'import _ from "lodash";',
        "export const x = _;",
        "",
      ].join("\n"),
    );

    const findings: Finding[] = [
      {
        ruleId: "no-forbidden-imports",
        severity: "error",
        filePath: "src/a.ts",
        message: 'Forbidden import "lodash"',
        location: { line: 2, column: 1 },
      },
      {
        ruleId: "no-forbidden-imports",
        severity: "error",
        filePath: "src/a.ts",
        message: "other",
        location: { line: 3, column: 1 },
      },
    ];

    const result = await filterInlineSuppressions(findings, root);
    expect(result.suppressed).toHaveLength(1);
    expect(result.suppressed[0]?.location?.line).toBe(2);
    expect(result.active).toHaveLength(1);
    expect(result.active[0]?.location?.line).toBe(3);
  });
});
