import type { A } from "./a.js";
import { type B, value } from "./b.js";
import { type C, type D } from "./c.js";
export type { A as AOut } from "./a.js";

export function use(): unknown {
  return value as unknown as B & C & D & A;
}
