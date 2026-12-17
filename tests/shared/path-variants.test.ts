import { describe, expect, it } from "vitest";
import { pathVariantsForMatch } from "../../src/shared/path-variants.js";

describe("pathVariantsForMatch", () => {
  it("includes ts/tsx stand-ins for js ESM specifier paths", () => {
    expect(pathVariantsForMatch("src/infra/db.js")).toEqual(
      expect.arrayContaining(["src/infra/db.js", "src/infra/db", "src/infra/db.ts"]),
    );
  });

  it("returns the path alone when there is no JS/TS extension", () => {
    expect(pathVariantsForMatch("README.md")).toEqual(["README.md"]);
  });
});
