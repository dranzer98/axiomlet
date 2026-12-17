import type { AnalyzedFile } from "../analyzers/types.js";
import type { Finding, Rule, RuleContext } from "../core/types.js";
import { assertBoolean, assertPlainObject } from "./helpers.js";

export interface NoCircularDependenciesOptions {
  /**
   * When true (default), skip `import type` / type-only edges.
   * Set false to treat type-only imports as graph edges.
   */
  ignoreTypeOnly: boolean;
}

interface CycleHit {
  nodes: string[];
  /** File whose import edge closes the cycle (within the cycle). */
  filePath: string;
}

/**
 * Normalize a cycle to its lexicographically smallest rotation for stable messages.
 */
export function normalizeCycle(nodes: readonly string[]): string[] {
  if (nodes.length === 0) {
    return [];
  }
  let bestIndex = 0;
  for (let i = 1; i < nodes.length; i += 1) {
    if (nodes[i]! < nodes[bestIndex]!) {
      bestIndex = i;
    }
  }
  return [...nodes.slice(bestIndex), ...nodes.slice(0, bestIndex)];
}

function cycleKey(nodes: readonly string[]): string {
  return normalizeCycle(nodes).join(" -> ");
}

/**
 * Find simple cycles among resolved local imports. Only cycles that touch at
 * least one changed path are returned.
 */
export function findCyclesTouching(
  files: readonly AnalyzedFile[],
  changedPaths: ReadonlySet<string>,
  ignoreTypeOnly: boolean,
): CycleHit[] {
  const adjacency = new Map<string, string[]>();
  for (const file of files) {
    const targets = new Set<string>();
    for (const reference of file.imports) {
      if (ignoreTypeOnly && reference.isTypeOnly === true) {
        continue;
      }
      if (reference.resolvedPath === undefined) {
        continue;
      }
      targets.add(reference.resolvedPath.replaceAll("\\", "/"));
    }
    adjacency.set(
      file.filePath,
      [...targets].sort((a, b) => a.localeCompare(b)),
    );
  }

  const knownFiles = new Set(adjacency.keys());
  const hits = new Map<string, CycleHit>();
  const pathStack: string[] = [];
  const onStack = new Set<string>();
  const visited = new Set<string>();

  function dfs(node: string): void {
    visited.add(node);
    pathStack.push(node);
    onStack.add(node);

    for (const next of adjacency.get(node) ?? []) {
      if (!knownFiles.has(next)) {
        continue;
      }
      if (!visited.has(next)) {
        dfs(next);
        continue;
      }
      if (!onStack.has(next)) {
        continue;
      }
      const start = pathStack.indexOf(next);
      if (start < 0) {
        continue;
      }
      const cycleNodes = pathStack.slice(start);
      if (!cycleNodes.some((entry) => changedPaths.has(entry))) {
        continue;
      }
      const key = cycleKey(cycleNodes);
      if (hits.has(key)) {
        continue;
      }
      const changedInCycle = cycleNodes
        .filter((entry) => changedPaths.has(entry))
        .sort((a, b) => a.localeCompare(b));
      hits.set(key, {
        nodes: normalizeCycle(cycleNodes),
        filePath: changedInCycle[0] ?? node,
      });
    }

    pathStack.pop();
    onStack.delete(node);
  }

  const roots = [...adjacency.keys()].sort((a, b) => a.localeCompare(b));
  for (const root of roots) {
    if (!visited.has(root)) {
      dfs(root);
    }
  }

  return [...hits.values()].sort((a, b) => cycleKey(a.nodes).localeCompare(cycleKey(b.nodes)));
}

export const noCircularDependenciesRule: Rule = {
  id: "no-circular-dependencies",
  description: "Detect circular dependencies among resolved local imports.",
  defaultSeverity: "error",

  validateOptions(options: unknown): NoCircularDependenciesOptions {
    const raw = assertPlainObject(options, this.id);
    for (const key of Object.keys(raw)) {
      if (key !== "ignoreTypeOnly") {
        throw new Error(
          `Rule "${this.id}" has unknown option "${key}". Allowed options: ignoreTypeOnly.`,
        );
      }
    }
    let ignoreTypeOnly = true;
    if ("ignoreTypeOnly" in raw) {
      assertBoolean(raw["ignoreTypeOnly"], this.id, "ignoreTypeOnly");
      ignoreTypeOnly = raw["ignoreTypeOnly"];
    }
    return { ignoreTypeOnly };
  },

  evaluate(context: RuleContext): Finding[] {
    const options = context.options as NoCircularDependenciesOptions;
    const changed = new Set(
      context.changeSet.files.filter((file) => file.kind !== "deleted").map((file) => file.path),
    );
    const cycles = findCyclesTouching(context.analysis.files, changed, options.ignoreTypeOnly);
    return cycles.map((cycle) => {
      const display = [...cycle.nodes, cycle.nodes[0]].join(" -> ");
      const finding: Finding = {
        ruleId: this.id,
        severity: context.severity,
        filePath: cycle.filePath,
        message: `Circular dependency detected: ${display}.`,
        suggestion: "Break the cycle by extracting a shared module or inverting a dependency.",
      };
      return finding;
    });
  },
};
