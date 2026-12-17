import type { Finding, Rule, RuleContext } from "../core/types.js";
import { assertPlainObject } from "./helpers.js";

export type NoCircularDependenciesOptions = Record<string, never>;

/**
 * Normalize a relative resolved path for graph keys (drop trailing extensions variants).
 * Uses the analyzer's resolvedPath as-is when present; also tries common extensions for edges.
 */
function normalizeKey(filePath: string): string {
  return filePath.replaceAll("\\", "/");
}

function stripKnownExtension(filePath: string): string {
  return filePath.replace(/\.(tsx|ts|jsx|js)$/i, "");
}

/**
 * Build adjacency list from analysis imports (resolved relative paths only).
 */
function buildGraph(files: RuleContext["analysis"]["files"]): Map<string, Set<string>> {
  const byKey = new Map<string, string>();
  for (const file of files) {
    const key = normalizeKey(file.filePath);
    byKey.set(key, key);
    byKey.set(stripKnownExtension(key), key);
  }

  const graph = new Map<string, Set<string>>();
  for (const file of files) {
    const from = normalizeKey(file.filePath);
    if (!graph.has(from)) {
      graph.set(from, new Set());
    }
    for (const reference of file.imports) {
      if (reference.resolvedPath === undefined) {
        continue;
      }
      const resolved = normalizeKey(reference.resolvedPath);
      const target =
        byKey.get(resolved) ??
        byKey.get(stripKnownExtension(resolved)) ??
        byKey.get(`${resolved}.ts`) ??
        byKey.get(`${resolved}.tsx`) ??
        byKey.get(`${resolved}.js`) ??
        byKey.get(`${resolved}.jsx`) ??
        byKey.get(`${resolved}/index.ts`) ??
        byKey.get(`${resolved}/index.js`);
      if (target === undefined || target === from) {
        continue;
      }
      graph.get(from)!.add(target);
    }
  }
  return graph;
}

/**
 * Find simple cycles. Returns each cycle as a path list starting at the
 * lexicographically smallest node, rotated to that start, for stable reporting.
 */
function findCycles(graph: Map<string, Set<string>>): string[][] {
  const nodes = [...graph.keys()].sort((a, b) => a.localeCompare(b));
  const cycles: string[][] = [];
  const seen = new Set<string>();

  function canonicalize(cycle: string[]): string {
    // cycle includes repeated start at end: [a,b,c,a]
    const body = cycle.slice(0, -1);
    let best = body;
    let bestKey = body.join("\0");
    for (let i = 1; i < body.length; i += 1) {
      const rotated = [...body.slice(i), ...body.slice(0, i)];
      const key = rotated.join("\0");
      if (key.localeCompare(bestKey) < 0) {
        best = rotated;
        bestKey = key;
      }
    }
    return `${best.join(" -> ")} -> ${best[0]}`;
  }

  function dfs(start: string, node: string, path: string[], stack: Set<string>): void {
    const neighbors = [...(graph.get(node) ?? [])].sort((a, b) => a.localeCompare(b));
    for (const next of neighbors) {
      if (next === start && path.length >= 2) {
        const cycle = [...path, start];
        const key = canonicalize(cycle);
        if (!seen.has(key)) {
          seen.add(key);
          const body = cycle.slice(0, -1);
          let best = body;
          let bestKey = body.join("\0");
          for (let i = 1; i < body.length; i += 1) {
            const rotated = [...body.slice(i), ...body.slice(0, i)];
            const keyRot = rotated.join("\0");
            if (keyRot.localeCompare(bestKey) < 0) {
              best = rotated;
              bestKey = keyRot;
            }
          }
          cycles.push([...best, best[0]!]);
        }
        continue;
      }
      if (stack.has(next)) {
        continue;
      }
      // Only explore nodes >= start to avoid reporting the same cycle from every entry.
      if (next.localeCompare(start) < 0) {
        continue;
      }
      stack.add(next);
      path.push(next);
      dfs(start, next, path, stack);
      path.pop();
      stack.delete(next);
    }
  }

  for (const start of nodes) {
    const stack = new Set<string>([start]);
    dfs(start, start, [start], stack);
  }

  cycles.sort((a, b) => a.join("\0").localeCompare(b.join("\0")));
  return cycles;
}

export const noCircularDependenciesRule: Rule = {
  id: "no-circular-dependencies",
  description: "Detect circular import dependencies among analyzed modules.",
  defaultSeverity: "error",

  validateOptions(options: unknown): NoCircularDependenciesOptions {
    const raw = assertPlainObject(options, this.id);
    if (Object.keys(raw).length > 0) {
      throw new Error(
        `Rule "${this.id}" does not accept options (got: ${Object.keys(raw).join(", ")}).`,
      );
    }
    return {};
  },

  evaluate(context: RuleContext): Finding[] {
    const changed = new Set(
      context.changeSet.files.filter((file) => file.kind !== "deleted").map((file) => file.path),
    );
    const graph = buildGraph(context.analysis.files);
    const cycles = findCycles(graph);
    const findings: Finding[] = [];

    for (const cycle of cycles) {
      const body = cycle.slice(0, -1);
      const touchesChange = body.some((node) => changed.has(node));
      if (!touchesChange) {
        continue;
      }
      // Report on the lexicographically first changed file in the cycle.
      const reportFile =
        body.filter((node) => changed.has(node)).sort((a, b) => a.localeCompare(b))[0] ?? body[0]!;
      const description = body.join(" -> ") + ` -> ${body[0]}`;
      findings.push({
        ruleId: this.id,
        severity: context.severity,
        filePath: reportFile,
        message: `Circular dependency detected: ${description}.`,
        suggestion: "Break the cycle by extracting a shared module or inverting a dependency.",
      });
    }

    return findings;
  },
};
