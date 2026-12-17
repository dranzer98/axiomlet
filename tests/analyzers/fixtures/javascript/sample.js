import { helper } from "./helper.js";
import lodash from "lodash";
const fs = require("node:fs");
const local = require("./local.js");

void import("./dynamic.js");

export { helper } from "./reexport.js";

export function run() {
  helper();
  void lodash;
  void fs;
  void local;
}
