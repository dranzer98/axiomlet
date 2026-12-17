import { dependencyPathFromReference, formatDependencyPath } from "../core/dependency-paths.js";
import type { Finding, Rule, RuleContext } from "../core/types.js";
import { matchAnyGlob } from "../shared/glob.js";
import { pathVariantsForMatch } from "../shared/path-variants.js";
import { assertPlainObject, assertStringArray, isPlainObject } from "./helpers.js";

export interface ArchitectureLayer {
  name: string;
  paths: string[];
  mayImport: string[];
}

export interface ArchitectureBoundariesOptions {
  layers: ArchitectureLayer[];
  /**
   * When true (default), skip `import type` / type-only bindings.
   * Set false to enforce layer edges on type-only imports too.
   */
  ignoreTypeOnly: boolean;
}

function layerForPath(layers: readonly ArchitectureLayer[], filePath: string): string | undefined {
  const candidates = pathVariantsForMatch(filePath);
  for (const layer of layers) {
    if (candidates.some((candidate) => matchAnyGlob(layer.paths, candidate))) {
      return layer.name;
    }
  }
  return undefined;
}

function assertBoolean(value: unknown, ruleId: string, field: string): asserts value is boolean {
  if (typeof value !== "boolean") {
    throw new Error(`Rule "${ruleId}" options.${field} must be a boolean.`);
  }
}

export const architectureBoundariesRule: Rule = {
  id: "architecture-boundaries",
  description: "Define allowed dependency directions between repository layers.",
  defaultSeverity: "error",

  validateOptions(options: unknown): ArchitectureBoundariesOptions {
    const raw = assertPlainObject(options, this.id);
    for (const key of Object.keys(raw)) {
      if (key !== "layers" && key !== "ignoreTypeOnly") {
        throw new Error(
          `Rule "${this.id}" has unknown option "${key}". Allowed options: layers, ignoreTypeOnly.`,
        );
      }
    }
    if (!("layers" in raw)) {
      throw new Error(`Rule "${this.id}" requires options.layers (array of layer definitions).`);
    }
    const layersRaw = raw["layers"];
    if (!Array.isArray(layersRaw) || layersRaw.length === 0) {
      throw new Error(`Rule "${this.id}" options.layers must be a non-empty array.`);
    }

    let ignoreTypeOnly = true;
    if ("ignoreTypeOnly" in raw) {
      assertBoolean(raw["ignoreTypeOnly"], this.id, "ignoreTypeOnly");
      ignoreTypeOnly = raw["ignoreTypeOnly"];
    }

    const layers: ArchitectureLayer[] = [];
    const names = new Set<string>();
    for (let i = 0; i < layersRaw.length; i += 1) {
      const entry = layersRaw[i];
      if (!isPlainObject(entry)) {
        throw new Error(`Rule "${this.id}" options.layers[${i}] must be a mapping.`);
      }
      for (const key of Object.keys(entry)) {
        if (key !== "name" && key !== "paths" && key !== "mayImport") {
          throw new Error(
            `Rule "${this.id}" options.layers[${i}] has unknown key "${key}". Allowed: name, paths, mayImport.`,
          );
        }
      }
      const name = entry["name"];
      if (typeof name !== "string" || name.trim().length === 0) {
        throw new Error(`Rule "${this.id}" options.layers[${i}].name must be a non-empty string.`);
      }
      if (names.has(name)) {
        throw new Error(`Rule "${this.id}" has duplicate layer name "${name}".`);
      }
      names.add(name);
      assertStringArray(entry["paths"], this.id, `layers[${i}].paths`);
      assertStringArray(entry["mayImport"], this.id, `layers[${i}].mayImport`);
      layers.push({
        name,
        paths: [...(entry["paths"] as string[])],
        mayImport: [...(entry["mayImport"] as string[])],
      });
    }

    for (const layer of layers) {
      for (const target of layer.mayImport) {
        if (!names.has(target)) {
          throw new Error(
            `Rule "${this.id}" layer "${layer.name}" mayImport references unknown layer "${target}".`,
          );
        }
      }
    }

    return { layers, ignoreTypeOnly };
  },

  evaluate(context: RuleContext): Finding[] {
    const options = context.options as ArchitectureBoundariesOptions;
    const changed = new Set(
      context.changeSet.files.filter((file) => file.kind !== "deleted").map((file) => file.path),
    );
    const findings: Finding[] = [];

    for (const file of context.analysis.files) {
      if (!changed.has(file.filePath)) {
        continue;
      }
      const sourceLayer = layerForPath(options.layers, file.filePath);
      if (sourceLayer === undefined) {
        continue;
      }
      const layer = options.layers.find((entry) => entry.name === sourceLayer);
      if (layer === undefined) {
        continue;
      }
      const allowed = new Set(layer.mayImport);

      for (const reference of file.imports) {
        if (options.ignoreTypeOnly && reference.isTypeOnly === true) {
          continue;
        }
        if (reference.resolvedPath === undefined) {
          continue;
        }
        const targetLayer = layerForPath(options.layers, reference.resolvedPath);
        if (targetLayer === undefined) {
          continue;
        }
        if (allowed.has(targetLayer)) {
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
          message: `Layer "${sourceLayer}" must not import layer "${targetLayer}"${via}.`,
          suggestion: `Allow "${targetLayer}" in architecture-boundaries layer "${sourceLayer}".mayImport, or remove the dependency.`,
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
