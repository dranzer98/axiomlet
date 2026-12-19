import { readdir, readFile, stat } from "node:fs/promises";
import path from "node:path";
import type { AnalysisResult } from "../analyzers/types.js";
import {
  buildImportAdjacency,
  explainDependencyPath,
  findDependencyPaths,
  formatDependencyPathNote,
  type DependencyPathExplanation,
} from "../core/dependency-paths.js";
import type { Finding, Rule, RuleContext } from "../core/types.js";
import { listSnapshotFiles, type FileContentProvider } from "../git/content.js";
import { matchAnyGlob } from "../shared/glob.js";
import { pathVariantsForMatch } from "../shared/path-variants.js";
import { assertBoolean, assertPlainObject, assertStringArray, isPlainObject } from "./helpers.js";

export interface ArchitecturePackage {
  name: string;
  paths: string[];
  mayImport: string[];
  /**
   * Optional package directory (repository-relative). When `paths` is omitted,
   * expands to `[root, root/**]`. When both are set, `paths` wins.
   */
  root?: string;
}

export type PackageNameFrom = "directory" | "packageJson";

/**
 * Discover packages from workspace-style directory layouts
 * (`packages/*`, `apps/*`, `libs/*`, nested `services/*`, and similar).
 */
export interface PackageDiscoverSpec {
  /**
   * Directory globs relative to the repository root.
   * Supported shapes: `packages/*`, `apps/*`, `libs/*`, `services/*`,
   * or a nested single-star segment such as `packages/tools/*`.
   */
  roots: string[];
  /** How to name each discovered package (default: `directory`). */
  nameFrom: PackageNameFrom;
  /** When true (default), each discovered package may import itself. */
  mayImportSelf: boolean;
  /**
   * Extra mayImport targets applied to every discovered package
   * (names must exist after discovery + explicit packages merge).
   */
  mayImport: string[];
  /**
   * When true, every discovered package may import every discovered package
   * (including self). Explicit `mayImport` / `mayImportSelf` still apply.
   */
  allowAllDiscovered: boolean;
}

export interface PackageBoundariesOptions {
  packages: ArchitecturePackage[];
  discover: PackageDiscoverSpec[];
  /**
   * When true (default), skip `import type` / type-only bindings.
   */
  ignoreTypeOnly: boolean;
  /**
   * When true, also flag reachable disallowed packages through intermediate
   * imports in the analysis graph (not only direct / re-export edges).
   */
  checkTransitive: boolean;
}

function packageForPath(
  packages: readonly ArchitecturePackage[],
  filePath: string,
): string | undefined {
  const candidates = pathVariantsForMatch(filePath);
  for (const entry of packages) {
    if (candidates.some((candidate) => matchAnyGlob(entry.paths, candidate))) {
      return entry.name;
    }
  }
  return undefined;
}

function pathsFromRoot(root: string): string[] {
  const normalized = root.replaceAll("\\", "/").replace(/\/+$/, "");
  return [normalized, `${normalized}/**`];
}

function parseDiscoverSpec(ruleId: string, index: number, raw: unknown): PackageDiscoverSpec {
  if (!isPlainObject(raw)) {
    throw new Error(`Rule "${ruleId}" options.discover[${index}] must be a mapping.`);
  }
  for (const key of Object.keys(raw)) {
    if (
      key !== "roots" &&
      key !== "nameFrom" &&
      key !== "mayImportSelf" &&
      key !== "mayImport" &&
      key !== "allowAllDiscovered"
    ) {
      throw new Error(
        `Rule "${ruleId}" options.discover[${index}] has unknown key "${key}". Allowed: roots, nameFrom, mayImportSelf, mayImport, allowAllDiscovered.`,
      );
    }
  }
  if (!("roots" in raw)) {
    throw new Error(`Rule "${ruleId}" options.discover[${index}] requires roots.`);
  }
  assertStringArray(raw["roots"], ruleId, `discover[${index}].roots`);
  if ((raw["roots"] as string[]).length === 0) {
    throw new Error(`Rule "${ruleId}" options.discover[${index}].roots must be non-empty.`);
  }
  for (const root of raw["roots"] as string[]) {
    if (!root.includes("*")) {
      throw new Error(
        `Rule "${ruleId}" options.discover[${index}].roots entry "${root}" must include a * segment (for example packages/*).`,
      );
    }
  }

  let nameFrom: PackageNameFrom = "directory";
  if ("nameFrom" in raw) {
    const value = raw["nameFrom"];
    if (value !== "directory" && value !== "packageJson") {
      throw new Error(
        `Rule "${ruleId}" options.discover[${index}].nameFrom must be "directory" or "packageJson".`,
      );
    }
    nameFrom = value;
  }

  let mayImportSelf = true;
  if ("mayImportSelf" in raw) {
    assertBoolean(raw["mayImportSelf"], ruleId, `discover[${index}].mayImportSelf`);
    mayImportSelf = raw["mayImportSelf"];
  }

  let mayImport: string[] = [];
  if ("mayImport" in raw) {
    assertStringArray(raw["mayImport"], ruleId, `discover[${index}].mayImport`);
    mayImport = [...(raw["mayImport"] as string[])];
  }

  let allowAllDiscovered = false;
  if ("allowAllDiscovered" in raw) {
    assertBoolean(raw["allowAllDiscovered"], ruleId, `discover[${index}].allowAllDiscovered`);
    allowAllDiscovered = raw["allowAllDiscovered"];
  }

  return {
    roots: [...(raw["roots"] as string[])],
    nameFrom,
    mayImportSelf,
    mayImport,
    allowAllDiscovered,
  };
}

function parsePackageEntry(ruleId: string, index: number, entry: unknown): ArchitecturePackage {
  if (!isPlainObject(entry)) {
    throw new Error(`Rule "${ruleId}" options.packages[${index}] must be a mapping.`);
  }
  for (const key of Object.keys(entry)) {
    if (key !== "name" && key !== "paths" && key !== "mayImport" && key !== "root") {
      throw new Error(
        `Rule "${ruleId}" options.packages[${index}] has unknown key "${key}". Allowed: name, paths, mayImport, root.`,
      );
    }
  }
  const name = entry["name"];
  if (typeof name !== "string" || name.trim().length === 0) {
    throw new Error(`Rule "${ruleId}" options.packages[${index}].name must be a non-empty string.`);
  }

  let root: string | undefined;
  if ("root" in entry) {
    const value = entry["root"];
    if (typeof value !== "string" || value.trim().length === 0) {
      throw new Error(
        `Rule "${ruleId}" options.packages[${index}].root must be a non-empty string.`,
      );
    }
    root = value.replaceAll("\\", "/").replace(/\/+$/, "");
  }

  let paths: string[];
  if ("paths" in entry) {
    assertStringArray(entry["paths"], ruleId, `packages[${index}].paths`);
    paths = [...(entry["paths"] as string[])];
  } else if (root !== undefined) {
    paths = pathsFromRoot(root);
  } else {
    throw new Error(`Rule "${ruleId}" options.packages[${index}] requires paths or root.`);
  }

  assertStringArray(entry["mayImport"], ruleId, `packages[${index}].mayImport`);
  const result: ArchitecturePackage = {
    name,
    paths,
    mayImport: [...(entry["mayImport"] as string[])],
  };
  if (root !== undefined) {
    result.root = root;
  }
  return result;
}

/**
 * Expand a single-star directory glob such as `packages/*` or `apps/web/*`
 * into concrete child directory paths relative to the repository root.
 */
function assertDiscoverRootGlob(rootGlob: string): { parentRel: string } {
  const normalized = rootGlob.replaceAll("\\", "/").replace(/\/+$/, "");
  const starIndex = normalized.indexOf("*");
  if (starIndex < 0 || normalized.includes("**") || normalized.indexOf("*", starIndex + 1) >= 0) {
    throw new Error(
      `package-boundaries discover root "${rootGlob}" must contain exactly one * segment (for example packages/*).`,
    );
  }
  if (!normalized.endsWith("/*") && normalized !== "*") {
    // Allow packages/* only (star as final path segment)
    const after = normalized.slice(starIndex);
    if (after !== "*") {
      throw new Error(
        `package-boundaries discover root "${rootGlob}" must end with /* (single directory segment).`,
      );
    }
  }
  return { parentRel: normalized === "*" ? "" : normalized.slice(0, -2) };
}

async function expandRootGlobFromWorkingTree(
  repositoryRoot: string,
  rootGlob: string,
): Promise<string[]> {
  const { parentRel } = assertDiscoverRootGlob(rootGlob);
  const parentAbs =
    parentRel.length === 0 ? repositoryRoot : path.resolve(repositoryRoot, parentRel);
  let entries: string[];
  try {
    entries = await readdir(parentAbs);
  } catch {
    return [];
  }

  const results: string[] = [];
  for (const name of entries.sort((a, b) => a.localeCompare(b))) {
    if (name === "node_modules" || name.startsWith(".")) {
      continue;
    }
    const childRel = parentRel.length === 0 ? name : `${parentRel}/${name}`;
    const childAbs = path.resolve(repositoryRoot, childRel);
    try {
      const info = await stat(childAbs);
      if (info.isDirectory()) {
        results.push(childRel.replaceAll("\\", "/"));
      }
    } catch {
      // skip unreadable entries
    }
  }
  return results;
}

async function expandRootGlobFromSnapshot(
  content: FileContentProvider,
  rootGlob: string,
): Promise<string[]> {
  const { parentRel } = assertDiscoverRootGlob(rootGlob);
  const files = await listSnapshotFiles(content);
  const prefix = parentRel.length === 0 ? "" : `${parentRel}/`;
  const children = new Set<string>();
  for (const filePath of files) {
    if (prefix.length > 0 && !filePath.startsWith(prefix)) {
      continue;
    }
    const rest = prefix.length === 0 ? filePath : filePath.slice(prefix.length);
    const slash = rest.indexOf("/");
    if (slash <= 0) {
      continue;
    }
    const name = rest.slice(0, slash);
    if (name === "node_modules" || name.startsWith(".")) {
      continue;
    }
    children.add(prefix.length === 0 ? name : `${parentRel}/${name}`);
  }
  return [...children].sort((a, b) => a.localeCompare(b));
}

async function expandRootGlob(
  repositoryRoot: string,
  rootGlob: string,
  content: FileContentProvider | undefined,
): Promise<string[]> {
  if (content !== undefined) {
    return expandRootGlobFromSnapshot(content, rootGlob);
  }
  return expandRootGlobFromWorkingTree(repositoryRoot, rootGlob);
}

function packageNameFromJson(raw: string): string | undefined {
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!isPlainObject(parsed)) {
      return undefined;
    }
    const name = parsed["name"];
    return typeof name === "string" && name.trim().length > 0 ? name.trim() : undefined;
  } catch {
    return undefined;
  }
}

async function readPackageJsonName(
  repositoryRoot: string,
  packageRoot: string,
  content: FileContentProvider | undefined,
): Promise<string | undefined> {
  const relative = `${packageRoot.replaceAll("\\", "/")}/package.json`;
  if (content !== undefined) {
    const read = await content.readText(relative);
    if (!read.ok) {
      return undefined;
    }
    return packageNameFromJson(read.content);
  }
  const packageJsonPath = path.resolve(repositoryRoot, packageRoot, "package.json");
  try {
    const raw = await readFile(packageJsonPath, "utf8");
    return packageNameFromJson(raw);
  } catch {
    return undefined;
  }
}

async function discoverPackages(
  repositoryRoot: string,
  specs: readonly PackageDiscoverSpec[],
  content: FileContentProvider | undefined,
): Promise<ArchitecturePackage[]> {
  const discovered: ArchitecturePackage[] = [];

  for (const spec of specs) {
    const batchNames: string[] = [];
    for (const rootGlob of spec.roots) {
      const dirs = await expandRootGlob(repositoryRoot, rootGlob, content);
      for (const dir of dirs) {
        let name = path.posix.basename(dir);
        if (spec.nameFrom === "packageJson") {
          const fromJson = await readPackageJsonName(repositoryRoot, dir, content);
          if (fromJson !== undefined) {
            name = fromJson;
          }
        }
        if (discovered.some((entry) => entry.name === name) || batchNames.includes(name)) {
          throw new Error(
            `package-boundaries discover produced duplicate package name "${name}" (from "${dir}").`,
          );
        }
        batchNames.push(name);
        const mayImport = new Set<string>(spec.mayImport);
        if (spec.mayImportSelf) {
          mayImport.add(name);
        }
        discovered.push({
          name,
          root: dir,
          paths: pathsFromRoot(dir),
          mayImport: [...mayImport].sort((a, b) => a.localeCompare(b)),
        });
      }
    }

    if (spec.allowAllDiscovered && batchNames.length > 0) {
      const allowSet = new Set(batchNames);
      for (const entry of discovered) {
        if (!allowSet.has(entry.name)) {
          continue;
        }
        const merged = new Set([...entry.mayImport, ...batchNames]);
        entry.mayImport = [...merged].sort((a, b) => a.localeCompare(b));
      }
    }
  }

  return discovered;
}

function mergePackages(
  explicit: readonly ArchitecturePackage[],
  discovered: readonly ArchitecturePackage[],
): ArchitecturePackage[] {
  const byName = new Map<string, ArchitecturePackage>();
  for (const entry of discovered) {
    byName.set(entry.name, {
      name: entry.name,
      paths: [...entry.paths],
      mayImport: [...entry.mayImport],
      ...(entry.root !== undefined ? { root: entry.root } : {}),
    });
  }
  for (const entry of explicit) {
    // Explicit packages override discover on name collision.
    byName.set(entry.name, {
      name: entry.name,
      paths: [...entry.paths],
      mayImport: [...entry.mayImport],
      ...(entry.root !== undefined ? { root: entry.root } : {}),
    });
  }
  return [...byName.values()].sort((a, b) => a.name.localeCompare(b.name));
}

function validateMayImportReferences(packages: readonly ArchitecturePackage[]): void {
  const names = new Set(packages.map((entry) => entry.name));
  for (const entry of packages) {
    for (const target of entry.mayImport) {
      if (!names.has(target)) {
        throw new Error(
          `package-boundaries package "${entry.name}" mayImport references unknown package "${target}".`,
        );
      }
    }
  }
}

function findingFromExplanation(
  ruleId: string,
  severity: Finding["severity"],
  filePath: string,
  sourcePackage: string,
  targetPackage: string,
  explanation: DependencyPathExplanation | undefined,
  specifier: string | undefined,
  location: { line?: number; column?: number } | undefined,
): Finding {
  const via = formatDependencyPathNote(explanation, specifier);
  const finding: Finding = {
    ruleId,
    severity,
    filePath,
    message: `Package "${sourcePackage}" must not import package "${targetPackage}"${via}.`,
    suggestion: `Allow "${targetPackage}" in package-boundaries package "${sourcePackage}".mayImport, or remove the dependency.`,
  };
  if (explanation !== undefined && explanation.path.length > 0) {
    finding.dependencyPath = explanation.path;
  }
  if (location?.line !== undefined || location?.column !== undefined) {
    finding.location = { ...location };
  }
  return finding;
}

function collectTransitiveFindings(
  ruleId: string,
  severity: Finding["severity"],
  packages: readonly ArchitecturePackage[],
  analysis: AnalysisResult,
  changedFiles: readonly string[],
  ignoreTypeOnly: boolean,
  alreadyReported: Set<string>,
): Finding[] {
  const adjacency = buildImportAdjacency(analysis.files, ignoreTypeOnly);
  const findings: Finding[] = [];

  for (const filePath of [...changedFiles].sort((a, b) => a.localeCompare(b))) {
    const sourcePackage = packageForPath(packages, filePath);
    if (sourcePackage === undefined) {
      continue;
    }
    const pkg = packages.find((entry) => entry.name === sourcePackage);
    if (pkg === undefined) {
      continue;
    }
    const allowed = new Set(pkg.mayImport);
    const queue = [filePath];
    const visited = new Set<string>([filePath]);
    const parent = new Map<string, string>();

    while (queue.length > 0) {
      const current = queue.shift();
      if (current === undefined) {
        break;
      }
      for (const next of adjacency.get(current) ?? []) {
        if (visited.has(next)) {
          continue;
        }
        visited.add(next);
        parent.set(next, current);

        const targetPackage = packageForPath(packages, next);
        if (targetPackage !== undefined && !allowed.has(targetPackage)) {
          const key = `${filePath}|${targetPackage}`;
          if (!alreadyReported.has(key)) {
            alreadyReported.add(key);
            const paths = findDependencyPaths(analysis, filePath, next, {
              ignoreTypeOnly,
              maxPaths: 3,
            });
            const path =
              paths[0] ??
              (() => {
                // Reconstruct from BFS parents as a fallback.
                const hops = [next];
                let cursor: string | undefined = next;
                while (cursor !== undefined && cursor !== filePath) {
                  cursor = parent.get(cursor);
                  if (cursor !== undefined) {
                    hops.unshift(cursor);
                  }
                }
                return hops;
              })();
            const explanation: DependencyPathExplanation = {
              path,
              kind: path.length > 2 ? "transitive" : "direct",
              alternates: paths.slice(1),
            };
            findings.push(
              findingFromExplanation(
                ruleId,
                severity,
                filePath,
                sourcePackage,
                targetPackage,
                explanation,
                undefined,
                undefined,
              ),
            );
          }
          // Do not walk through a disallowed package.
          continue;
        }
        queue.push(next);
      }
    }
  }

  return findings;
}

export const packageBoundariesRule: Rule = {
  id: "package-boundaries",
  description: "Define allowed dependency directions between repository packages.",
  defaultSeverity: "error",

  validateOptions(options: unknown): PackageBoundariesOptions {
    const raw = assertPlainObject(options, this.id);
    for (const key of Object.keys(raw)) {
      if (
        key !== "packages" &&
        key !== "discover" &&
        key !== "ignoreTypeOnly" &&
        key !== "checkTransitive"
      ) {
        throw new Error(
          `Rule "${this.id}" has unknown option "${key}". Allowed options: packages, discover, ignoreTypeOnly, checkTransitive.`,
        );
      }
    }

    let ignoreTypeOnly = true;
    if ("ignoreTypeOnly" in raw) {
      assertBoolean(raw["ignoreTypeOnly"], this.id, "ignoreTypeOnly");
      ignoreTypeOnly = raw["ignoreTypeOnly"];
    }

    let checkTransitive = false;
    if ("checkTransitive" in raw) {
      assertBoolean(raw["checkTransitive"], this.id, "checkTransitive");
      checkTransitive = raw["checkTransitive"];
    }

    const packages: ArchitecturePackage[] = [];
    const names = new Set<string>();
    if ("packages" in raw) {
      const packagesRaw = raw["packages"];
      if (!Array.isArray(packagesRaw)) {
        throw new Error(`Rule "${this.id}" options.packages must be an array.`);
      }
      for (let i = 0; i < packagesRaw.length; i += 1) {
        const entry = parsePackageEntry(this.id, i, packagesRaw[i]);
        if (names.has(entry.name)) {
          throw new Error(`Rule "${this.id}" has duplicate package name "${entry.name}".`);
        }
        names.add(entry.name);
        packages.push(entry);
      }
    }

    const discover: PackageDiscoverSpec[] = [];
    if ("discover" in raw) {
      const discoverRaw = raw["discover"];
      if (!Array.isArray(discoverRaw)) {
        throw new Error(`Rule "${this.id}" options.discover must be an array.`);
      }
      for (let i = 0; i < discoverRaw.length; i += 1) {
        discover.push(parseDiscoverSpec(this.id, i, discoverRaw[i]));
      }
    }

    if (packages.length === 0 && discover.length === 0) {
      throw new Error(`Rule "${this.id}" requires options.packages and/or options.discover.`);
    }

    // Validate mayImport only for the explicit set; discover targets are checked after merge.
    if (discover.length === 0) {
      for (const entry of packages) {
        for (const target of entry.mayImport) {
          if (!names.has(target)) {
            throw new Error(
              `Rule "${this.id}" package "${entry.name}" mayImport references unknown package "${target}".`,
            );
          }
        }
      }
    }

    return { packages, discover, ignoreTypeOnly, checkTransitive };
  },

  async evaluate(context: RuleContext): Promise<Finding[]> {
    const options = context.options as PackageBoundariesOptions;
    const discovered =
      options.discover.length > 0
        ? await discoverPackages(context.repositoryRoot, options.discover, context.content)
        : [];
    const packages = mergePackages(options.packages, discovered);
    if (packages.length === 0) {
      return [];
    }
    validateMayImportReferences(packages);

    const changed = [...context.changeSet.files]
      .filter((file) => file.kind !== "deleted")
      .map((file) => file.path)
      .sort((a, b) => a.localeCompare(b));
    const changedSet = new Set(changed);
    const findings: Finding[] = [];
    const reported = new Set<string>();

    for (const file of context.analysis.files) {
      if (!changedSet.has(file.filePath)) {
        continue;
      }
      const sourcePackage = packageForPath(packages, file.filePath);
      if (sourcePackage === undefined) {
        continue;
      }
      const pkg = packages.find((entry) => entry.name === sourcePackage);
      if (pkg === undefined) {
        continue;
      }
      const allowed = new Set(pkg.mayImport);

      for (const reference of file.imports) {
        if (options.ignoreTypeOnly && reference.isTypeOnly === true) {
          continue;
        }
        if (reference.resolvedPath === undefined) {
          continue;
        }
        const targetPackage = packageForPath(packages, reference.resolvedPath);
        if (targetPackage === undefined) {
          continue;
        }
        if (allowed.has(targetPackage)) {
          continue;
        }
        const explanation = explainDependencyPath(context.analysis, file.filePath, reference, {
          ignoreTypeOnly: options.ignoreTypeOnly,
        });
        reported.add(`${file.filePath}|${targetPackage}`);
        findings.push(
          findingFromExplanation(
            this.id,
            context.severity,
            file.filePath,
            sourcePackage,
            targetPackage,
            explanation,
            reference.specifier,
            reference.location,
          ),
        );
      }
    }

    if (options.checkTransitive) {
      findings.push(
        ...collectTransitiveFindings(
          this.id,
          context.severity,
          packages,
          context.analysis,
          changed,
          options.ignoreTypeOnly,
          reported,
        ),
      );
    }

    return findings;
  },
};
