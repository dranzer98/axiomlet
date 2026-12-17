import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import path from "node:path";

const require = createRequire(import.meta.url);

interface PackageJson {
  name?: string;
  version?: string;
}

function loadPackageJson(): PackageJson {
  const here = path.dirname(fileURLToPath(import.meta.url));
  // dist/cli or src/cli → package root
  const candidates = [
    path.join(here, "../../package.json"),
    path.join(here, "../../../package.json"),
  ];
  for (const candidate of candidates) {
    try {
      return require(candidate) as PackageJson;
    } catch {
      // try next
    }
  }
  return { name: "axiomlet", version: "0.0.0" };
}

const pkg = loadPackageJson();

export const PACKAGE_NAME = pkg.name ?? "axiomlet";
export const PACKAGE_VERSION = pkg.version ?? "0.0.0";
