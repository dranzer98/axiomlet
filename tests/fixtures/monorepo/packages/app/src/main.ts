import { libValue } from "@lib/core";
import { local } from "@app/local.js";

export function main(): number {
  return libValue + local();
}
