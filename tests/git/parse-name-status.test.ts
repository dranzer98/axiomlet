import { describe, expect, it } from "vitest";
import {
  mergeChangedFiles,
  parseNameStatusZ,
  parseNulPathsAsAdded,
} from "../../src/git/parse-name-status.js";

describe("parseNameStatusZ", () => {
  it("parses added, modified, and deleted entries", () => {
    const stdout = ["A", "src/a.ts", "M", "src/b.ts", "D", "src/c.ts", ""].join("\0");
    expect(parseNameStatusZ(stdout)).toEqual([
      { path: "src/a.ts", kind: "added" },
      { path: "src/b.ts", kind: "modified" },
      { path: "src/c.ts", kind: "deleted" },
    ]);
  });

  it("parses renames and paths with spaces", () => {
    const stdout = ["R100", "old name.ts", "new name.ts", "M", "dir with spaces/file.ts", ""].join(
      "\0",
    );
    expect(parseNameStatusZ(stdout)).toEqual([
      {
        path: "new name.ts",
        kind: "renamed",
        previousPath: "old name.ts",
      },
      { path: "dir with spaces/file.ts", kind: "modified" },
    ]);
  });

  it("treats copy status as added at the destination", () => {
    const stdout = ["C100", "src/template.ts", "src/copy.ts", ""].join("\0");
    expect(parseNameStatusZ(stdout)).toEqual([{ path: "src/copy.ts", kind: "added" }]);
  });

  it("parses untracked paths as added", () => {
    expect(parseNulPathsAsAdded(["fresh.ts", "has space.ts", ""].join("\0"))).toEqual([
      { path: "fresh.ts", kind: "added" },
      { path: "has space.ts", kind: "added" },
    ]);
  });

  it("merges without duplicating paths", () => {
    const merged = mergeChangedFiles(
      [{ path: "a.ts", kind: "modified" }],
      [
        { path: "a.ts", kind: "added" },
        { path: "b.ts", kind: "added" },
      ],
    );
    expect(merged).toEqual([
      { path: "a.ts", kind: "modified" },
      { path: "b.ts", kind: "added" },
    ]);
  });
});
