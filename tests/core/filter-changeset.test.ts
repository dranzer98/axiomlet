import { describe, expect, it } from "vitest";
import { filterChangeSet } from "../../src/core/index.js";

describe("filterChangeSet", () => {
  it("applies include and exclude globs", () => {
    const filtered = filterChangeSet(
      {
        files: [
          { path: "src/a.ts", kind: "modified" },
          { path: "src/b.md", kind: "modified" },
          { path: "tests/a.test.ts", kind: "added" },
        ],
      },
      ["src/**", "tests/**"],
      ["**/*.md"],
    );
    expect(filtered.files.map((f) => f.path)).toEqual(["src/a.ts", "tests/a.test.ts"]);
  });
});
