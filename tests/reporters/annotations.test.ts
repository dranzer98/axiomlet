import { describe, expect, it } from "vitest";
import type { Finding } from "../../src/core/types.js";
import {
  annotationsReporter,
  escapeAnnotationData,
  escapeAnnotationProperty,
  formatAnnotationLine,
} from "../../src/reporters/annotations.js";

const sample: Finding[] = [
  {
    ruleId: "no-forbidden-imports",
    severity: "error",
    filePath: "src/a.ts",
    message: 'Forbidden import "lodash"',
    location: { line: 1, column: 10, endLine: 1, endColumn: 18 },
    suggestion: "Remove the import or allow it in config.",
  },
  {
    ruleId: "protected-paths",
    severity: "warning",
    filePath: "src/generated/x.ts",
    message: "Protected path modified",
  },
  {
    ruleId: "ownership",
    severity: "info",
    filePath: "docs/readme.md",
    message: "No ownership entry covers this path",
    location: { line: 2 },
  },
];

describe("annotation escaping", () => {
  it("encodes workflow command data and property delimiters", () => {
    expect(escapeAnnotationData("a%b\nc\rd")).toBe("a%25b%0Ac%0Dd");
    expect(escapeAnnotationProperty("rule:id,path")).toBe("rule%3Aid%2Cpath");
  });
});

describe("formatAnnotationLine", () => {
  it("maps severities and includes location properties", () => {
    const line = formatAnnotationLine(sample[0]!);
    expect(line.startsWith("::error ")).toBe(true);
    expect(line).toContain("file=src/a.ts");
    expect(line).toContain("line=1");
    expect(line).toContain("col=10");
    expect(line).toContain("endLine=1");
    expect(line).toContain("endColumn=18");
    expect(line).toContain("title=no-forbidden-imports");
    expect(line).toContain("Forbidden import");
    expect(line).toContain("remediation: Remove the import");
  });

  it("maps info to notice and omits missing location fields", () => {
    const warning = formatAnnotationLine(sample[1]!);
    expect(warning.startsWith("::warning ")).toBe(true);
    expect(warning).not.toContain("line=");
    expect(warning).not.toContain("col=");

    const notice = formatAnnotationLine(sample[2]!);
    expect(notice.startsWith("::notice ")).toBe(true);
    expect(notice).toContain("line=2");
    expect(notice).not.toContain("col=");
  });

  it("includes dependency path when present", () => {
    const line = formatAnnotationLine({
      ...sample[0]!,
      dependencyPath: ["src/a.ts", "src/b.ts"],
    });
    expect(line).toContain("path: src/a.ts -> src/b.ts");
  });
});

describe("annotationsReporter", () => {
  it("emits one workflow command per finding and diagnostic", () => {
    const output = annotationsReporter.format({
      findings: sample,
      meta: { preamble: ["ignored"] },
      diagnostics: [
        {
          filePath: "src/broken.ts",
          severity: "error",
          message: "Failed to parse",
          location: { line: 3, column: 1 },
        },
      ],
    });
    expect(output).not.toContain("ignored");
    const lines = output.trimEnd().split("\n");
    expect(lines).toHaveLength(4);
    expect(lines[0]).toMatch(/^::error /);
    expect(lines[1]).toMatch(/^::warning /);
    expect(lines[2]).toMatch(/^::notice /);
    expect(lines[3]).toMatch(/^::error file=src\/broken\.ts,title=analyzer,line=3,col=1::/);
  });

  it("emits an empty string when there are no findings or diagnostics", () => {
    expect(annotationsReporter.format({ findings: [] })).toBe("");
  });
});
