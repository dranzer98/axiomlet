import { mkdtemp, readFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  filterBaselineFindings,
  findingsToBaseline,
  loadBaselineFile,
  parseBaselineDocument,
  writeFindingsBaseline,
} from "../../src/adoption/baseline.js";
import { findingIdentity } from "../../src/adoption/identity.js";
import type { Finding } from "../../src/core/types.js";

const sample: Finding[] = [
  {
    ruleId: "protected-paths",
    severity: "warning",
    filePath: "src/generated/x.ts",
    message: "Protected path modified",
  },
  {
    ruleId: "no-forbidden-imports",
    severity: "error",
    filePath: "src/a.ts",
    message: 'Forbidden import "lodash"',
    location: { line: 1, column: 10 },
  },
];

describe("baseline", () => {
  it("serializes findings deterministically", () => {
    const doc = findingsToBaseline(sample);
    expect(doc.version).toBe(1);
    expect(doc.findings.map((f) => f.filePath)).toEqual(["src/a.ts", "src/generated/x.ts"]);
    const again = findingsToBaseline([...sample].reverse());
    expect(again).toEqual(doc);
  });

  it("filters baselined findings by identity", () => {
    const doc = findingsToBaseline([sample[0]!]);
    const result = filterBaselineFindings(sample, doc);
    expect(result.baselined).toHaveLength(1);
    expect(result.baselined[0]?.filePath).toBe("src/generated/x.ts");
    expect(result.active).toHaveLength(1);
    expect(result.active[0]?.filePath).toBe("src/a.ts");
  });

  it("round-trips through disk with stable identity", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "axiomlet-baseline-"));
    const filePath = path.join(dir, ".axiomlet-baseline.json");
    await writeFindingsBaseline(filePath, sample);
    const text = await readFile(filePath, "utf8");
    const parsed = parseBaselineDocument(JSON.parse(text) as unknown);
    const loaded = await loadBaselineFile(filePath, { required: true });
    expect(loaded).toEqual(parsed);

    for (const finding of sample) {
      expect(
        filterBaselineFindings([finding], loaded!).baselined.map((f) => findingIdentity(f)),
      ).toEqual([findingIdentity(finding)]);
    }
  });

  it("rejects invalid baseline documents", () => {
    expect(() => parseBaselineDocument({ version: 2, findings: [] })).toThrow(/version/);
    expect(() => parseBaselineDocument({ version: 1, findings: [{ ruleId: "" }] })).toThrow(
      /ruleId/,
    );
  });
});
