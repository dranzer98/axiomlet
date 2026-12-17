import { describe, expect, it } from "vitest";
import { mapGlobPath, matchGlob } from "../../src/shared/glob.js";

describe("matchGlob", () => {
  it("matches * within a segment and ** across segments", () => {
    expect(matchGlob("src/**/*.ts", "src/a/b.ts")).toBe(true);
    expect(matchGlob("src/**/*.ts", "src/a.ts")).toBe(true);
    expect(matchGlob("src/**/*.ts", "src/a/b.js")).toBe(false);
    expect(matchGlob("@app/infra/*", "@app/infra/db")).toBe(true);
    expect(matchGlob("@app/infra/*", "@app/infra/db/x")).toBe(false);
    expect(matchGlob("src/generated/**", "src/generated/a/b.ts")).toBe(true);
  });
});

describe("mapGlobPath", () => {
  it("maps source globs onto test globs with paired wildcards", () => {
    expect(mapGlobPath("src/domain/user.ts", "src/**/*.ts", "tests/**/*.test.ts")).toBe(
      "tests/domain/user.test.ts",
    );
    expect(mapGlobPath("src/user.ts", "src/**/*.ts", "tests/**/*.test.ts")).toBe(
      "tests/user.test.ts",
    );
  });
});
