import type { User } from "./types.js";
import { createUser } from "../domain/user.js";
import fs from "node:fs";
export { helper } from "./helper.js";
export type { User } from "./types.js";

void import("./lazy.js");

export function run(user: User): void {
  createUser(user);
  void fs;
}
