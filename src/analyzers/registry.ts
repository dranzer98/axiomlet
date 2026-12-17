import { javascriptAnalyzer } from "./javascript/index.js";
import { typescriptAnalyzer } from "./typescript/index.js";
import type { LanguageAnalyzer } from "./types.js";

/**
 * Simple analyzer registry. Milestone 3 registers TypeScript and JavaScript analyzers.
 */
export class AnalyzerRegistry {
  private readonly analyzers = new Map<string, LanguageAnalyzer>();

  register(analyzer: LanguageAnalyzer): void {
    if (this.analyzers.has(analyzer.id)) {
      throw new Error(`Analyzer already registered: ${analyzer.id}`);
    }
    this.analyzers.set(analyzer.id, analyzer);
  }

  get(id: string): LanguageAnalyzer | undefined {
    return this.analyzers.get(id);
  }

  list(): LanguageAnalyzer[] {
    return [...this.analyzers.values()].sort((a, b) => a.id.localeCompare(b.id));
  }

  /**
   * Return the first registered analyzer that claims to support the path, if any.
   */
  forFile(filePath: string): LanguageAnalyzer | undefined {
    for (const analyzer of this.list()) {
      if (analyzer.supports(filePath)) {
        return analyzer;
      }
    }
    return undefined;
  }
}

/**
 * Create a registry with the built-in MVP language analyzers.
 */
export function createDefaultAnalyzerRegistry(): AnalyzerRegistry {
  const registry = new AnalyzerRegistry();
  registry.register(typescriptAnalyzer);
  registry.register(javascriptAnalyzer);
  return registry;
}

export const defaultAnalyzerRegistry = createDefaultAnalyzerRegistry();
