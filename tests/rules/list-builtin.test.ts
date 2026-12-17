import { describe, expect, it } from "vitest";
import { listBuiltinRules } from "../../src/rules/index.js";

describe("listBuiltinRules", () => {
  it("returns an empty list until Milestone 4", () => {
    expect(listBuiltinRules()).toEqual([]);
  });
});
