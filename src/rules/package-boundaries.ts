import { dependencyPathFromReference, formatDependencyPath } from "../core/dependency-paths.js";
import type { Finding, Rule, RuleContext } from "../core/types.js";
import { matchAnyGlob } from "../shared/glob.js";
import { pathVariantsForMatch } from "../shared/path-variants.js";
import { assertPlainObject, assertStringArray, isPlainObject } from "./helpers.js";

export interface ArchitecturePackage {
  name: string;
  paths: string[];
  mayImport: string[];
}

export interface PackageBoundariesOptions {
  packages: ArchitecturePackage[];
  /**
   * When true (default), skip `import type` / type-only bindings.
   */
  ignoreTypeOnly: boolean;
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

function assertBoolean(value: unknown, ruleId: string, field: string): asserts value is boolean {
  if (typeof value !== "boolean") {
    throw new Error(`Rule "${ruleId}" options.${field} must be a boolean.`);
  }
}

export const packageBoundariesRule: Rule = {
  id: "package-boundaries",
  description: "Define allowed dependency directions between repository packages.",
  defaultSeverity: "error",

  validateOptions(options: unknown): PackageBoundariesOptions {
    const raw = assertPlainObject(options, this.id);
    for (const key of Object.keys(raw)) {
      if (key !== "packages" && key !== "ignoreTypeOnly") {
        throw new Error(
          `Rule "${this.id}" has unknown option "${key}". Allowed options: packages, ignoreTypeOnly.`,
        );
      }
    }
    if (!("packages" in raw)) {
      throw new Error(
        `Rule "${this.id}" requires options.packages (array of package definitions).`,
      );
    }
    const packagesRaw = raw["packages"];
    if (!Array.isArray(packagesRaw) || packagesRaw.length === 0) {
      throw new Error(`Rule "${this.id}" options.packages must be a non-empty array.`);
    }

    let ignoreTypeOnly = true;
    if ("ignoreTypeOnly" in raw) {
      assertBoolean(raw["ignoreTypeOnly"], this.id, "ignoreTypeOnly");
      ignoreTypeOnly = raw["ignoreTypeOnly"];
    }

    const packages: ArchitecturePackage[] = [];
    const names = new Set<string>();
    for (let i = 0; i < packagesRaw.length; i += 1) {
      const entry = packagesRaw[i];
      if (!isPlainObject(entry)) {
        throw new Error(`Rule "${this.id}" options.packages[${i}] must be a mapping.`);
      }
      for (const key of Object.keys(entry)) {
        if (key !== "name" && key !== "paths" && key !== "mayImport") {
          throw new Error(
            `Rule "${this.id}" options.packages[${i}] has unknown key "${key}". Allowed: name, paths, mayImport.`,
          );
        }
      }
      const name = entry["name"];
      if (typeof name !== "string" || name.trim().length === 0) {
        throw new Error(
          `Rule "${this.id}" options.packages[${i}].name must be a non-empty string.`,
        );
      }
      if (names.has(name)) {
        throw new Error(`Rule "${this.id}" has duplicate package name "${name}".`);
      }
      names.add(name);
      assertStringArray(entry["paths"], this.id, `packages[${i}].paths`);
      assertStringArray(entry["mayImport"], this.id, `packages[${i}].mayImport`);
      packages.push({
        name,
        paths: [...(entry["paths"] as string[])],
        mayImport: [...(entry["mayImport"] as string[])],
      });
    }

    for (const entry of packages) {
      for (const target of entry.mayImport) {
        if (!names.has(target)) {
          throw new Error(
            `Rule "${this.id}" package "${entry.name}" mayImport references unknown package "${target}".`,
          );
        }
      }
    }

    return { packages, ignoreTypeOnly };
  },

  evaluate(context: RuleContext): Finding[] {
    const options = context.options as PackageBoundariesOptions;
    const changed = new Set(
      context.changeSet.files.filter((file) => file.kind !== "deleted").map((file) => file.path),
    );
    const findings: Finding[] = [];

    for (const file of context.analysis.files) {
      if (!changed.has(file.filePath)) {
        continue;
      }
      const sourcePackage = packageForPath(options.packages, file.filePath);
      if (sourcePackage === undefined) {
        continue;
      }
      const pkg = options.packages.find((entry) => entry.name === sourcePackage);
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
        const targetPackage = packageForPath(options.packages, reference.resolvedPath);
        if (targetPackage === undefined) {
          continue;
        }
        if (allowed.has(targetPackage)) {
          continue;
        }
        const dependencyPath = dependencyPathFromReference(file.filePath, reference);
        const via =
          dependencyPath !== undefined && dependencyPath.length > 2
            ? ` path: ${formatDependencyPath(dependencyPath)}${
                reference.viaReExport === true ? " (re-export)" : ""
              }`
            : reference.viaReExport === true
              ? ` via re-export of "${reference.specifier}"`
              : ` (via "${reference.specifier}")`;
        const finding: Finding = {
          ruleId: this.id,
          severity: context.severity,
          filePath: file.filePath,
          message: `Package "${sourcePackage}" must not import package "${targetPackage}"${via}.`,
          suggestion: `Allow "${targetPackage}" in package-boundaries package "${sourcePackage}".mayImport, or remove the dependency.`,
        };
        if (dependencyPath !== undefined) {
          finding.dependencyPath = dependencyPath;
        }
        if (reference.location.line !== undefined || reference.location.column !== undefined) {
          finding.location = { ...reference.location };
        }
        findings.push(finding);
      }
    }

    return findings;
  },
};
