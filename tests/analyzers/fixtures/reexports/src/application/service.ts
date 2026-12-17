import { leak } from "../domain/index.js";

export function run(): string {
  return leak();
}
