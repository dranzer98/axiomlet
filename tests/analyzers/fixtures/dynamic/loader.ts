export async function load(): Promise<unknown> {
  const a = await import("./mod-a.js");
  void import(/* webpackChunkName: "b" */ "./mod-b.js");
  const req = require("./mod-c.js");
  // Non-literal: must not be extracted
  const name = "./mod-d.js";
  void import(name);
  return { a, req };
}
