import {
  buildImportAdjacency,
  explainDependencyPath,
  findDependencyPaths,
  formatDependencyPathNote,
  type DependencyPathExplanation,
} from "../core/dependency-paths.js";
import type { Finding, Rule, RuleContext } from "../core/types.js";
import type { AnalysisResult } from "../analyzers/types.js";
import { matchAnyGlob } from "../shared/glob.js";
import { pathVariantsForMatch } from "../shared/path-variants.js";
import { assertBoolean, assertPlainObject, assertStringArray, isPlainObject } from "./helpers.js";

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
  /**
   * When true, also flag reachable disallowed layers through intermediate
   * imports in the analysis graph (not only direct / re-export edges).
   */
  checkTransitive: boolean;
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

function findingFromExplanation(
  ruleId: string,
  severity: Finding["severity"],
  filePath: string,
  sourceLayer: string,
  targetLayer: string,
  explanation: DependencyPathExplanation | undefined,
  specifier: string | undefined,
  location: { line?: number; column?: number } | undefined,
): Finding {
  const via = formatDependencyPathNote(explanation, specifier);
  const finding: Finding = {
    ruleId,
    severity,
    filePath,
    message: `Layer "${sourceLayer}" must not import layer "${targetLayer}"${via}.`,
    suggestion: `Allow "${targetLayer}" in architecture-boundaries layer "${sourceLayer}".mayImport, or remove the dependency.`,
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
  layers: readonly ArchitectureLayer[],
  analysis: AnalysisResult,
  changedFiles: readonly string[],
  ignoreTypeOnly: boolean,
  alreadyReported: Set<string>,
): Finding[] {
  const adjacency = buildImportAdjacency(analysis.files, ignoreTypeOnly);
  const findings: Finding[] = [];

  for (const filePath of [...changedFiles].sort((a, b) => a.localeCompare(b))) {
    const sourceLayer = layerForPath(layers, filePath);
    if (sourceLayer === undefined) {
      continue;
    }
    const layer = layers.find((entry) => entry.name === sourceLayer);
    if (layer === undefined) {
      continue;
    }
    const allowed = new Set(layer.mayImport);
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

        const targetLayer = layerForPath(layers, next);
        if (targetLayer !== undefined && !allowed.has(targetLayer)) {
          const key = `${filePath}|${targetLayer}`;
          if (!alreadyReported.has(key)) {
            alreadyReported.add(key);
            const paths = findDependencyPaths(analysis, filePath, next, {
              ignoreTypeOnly,
              maxPaths: 3,
            });
            const path =
              paths[0] ??
              (() => {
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
                sourceLayer,
                targetLayer,
                explanation,
                undefined,
                undefined,
              ),
            );
          }
          continue;
        }
        queue.push(next);
      }
    }
  }

  return findings;
}

export const architectureBoundariesRule: Rule = {
  id: "architecture-boundaries",
  description: "Define allowed dependency directions between repository layers.",
  defaultSeverity: "error",

  validateOptions(options: unknown): ArchitectureBoundariesOptions {
    const raw = assertPlainObject(options, this.id);
    for (const key of Object.keys(raw)) {
      if (key !== "layers" && key !== "ignoreTypeOnly" && key !== "checkTransitive") {
        throw new Error(
          `Rule "${this.id}" has unknown option "${key}". Allowed options: layers, ignoreTypeOnly, checkTransitive.`,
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

    let checkTransitive = false;
    if ("checkTransitive" in raw) {
      assertBoolean(raw["checkTransitive"], this.id, "checkTransitive");
      checkTransitive = raw["checkTransitive"];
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

    return { layers, ignoreTypeOnly, checkTransitive };
  },

  evaluate(context: RuleContext): Finding[] {
    const options = context.options as ArchitectureBoundariesOptions;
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
        const explanation = explainDependencyPath(context.analysis, file.filePath, reference, {
          ignoreTypeOnly: options.ignoreTypeOnly,
        });
        reported.add(`${file.filePath}|${targetLayer}`);
        findings.push(
          findingFromExplanation(
            this.id,
            context.severity,
            file.filePath,
            sourceLayer,
            targetLayer,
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
          options.layers,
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
