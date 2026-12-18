import { cppAnalyzerFromLanguages } from "./cpp/index.js";
import { csharpAnalyzer } from "./csharp/index.js";
import { goAnalyzer } from "./go/index.js";
import { javaAnalyzer } from "./java/index.js";
import { javascriptAnalyzer } from "./javascript/index.js";
import { pythonAnalyzer } from "./python/index.js";
import { rustAnalyzerFromLanguages, type CargoMetadataRunner } from "./rust/index.js";
import { typescriptAnalyzer } from "./typescript/index.js";
import type { LanguageAnalyzer } from "./types.js";

/**
 * Simple analyzer registry. Built-in analyzers register on the default instance.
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

  /**
   * Collect every extension claimed by registered analyzers (sorted, unique).
   */
  allExtensions(): string[] {
    const extensions = new Set<string>();
    for (const analyzer of this.list()) {
      for (const ext of analyzer.extensions) {
        extensions.add(ext.toLowerCase());
      }
    }
    return [...extensions].sort((a, b) => a.localeCompare(b));
  }
}

export interface CreateDefaultAnalyzerRegistryOptions {
  /** Normalized Axiomlet `languages` map (typescript.tsconfig, cpp.compileCommands, ...). */
  languages?: Record<string, unknown>;
  /** Injectable cargo metadata runner for Rust level-2 tests. */
  cargoMetadataRunner?: CargoMetadataRunner;
}

/**
 * Create a registry with the built-in language analyzers.
 * When `languages` is provided, Rust/C++ analyzers honor offline project settings.
 */
export function createDefaultAnalyzerRegistry(
  options: CreateDefaultAnalyzerRegistryOptions = {},
): AnalyzerRegistry {
  const registry = new AnalyzerRegistry();
  registry.register(typescriptAnalyzer);
  registry.register(javascriptAnalyzer);
  registry.register(pythonAnalyzer);
  registry.register(goAnalyzer);
  registry.register(javaAnalyzer);
  registry.register(csharpAnalyzer);
  registry.register(
    rustAnalyzerFromLanguages(options.languages, {
      ...(options.cargoMetadataRunner !== undefined
        ? { cargoMetadataRunner: options.cargoMetadataRunner }
        : {}),
    }),
  );
  registry.register(cppAnalyzerFromLanguages(options.languages));
  return registry;
}

export const defaultAnalyzerRegistry = createDefaultAnalyzerRegistry();
