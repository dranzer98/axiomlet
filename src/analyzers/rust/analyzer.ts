import type { FileContentProvider } from "../../git/content.js";
import { createWorkingTreeContentProvider } from "../../git/content.js";
import { materializeSnapshotToTemp } from "../../git/materialize-snapshot.js";
import { RUST_EXTENSIONS } from "../detect-language.js";
import type {
  AnalyzeRequest,
  AnalysisResult,
  AnalyzedFile,
  AnalyzerDiagnostic,
  LanguageAnalyzer,
} from "../types.js";
import {
  cargoMetadataEnabledFromLanguages,
  findCargoManifestDir,
  loadCargoMetadata,
  resolveWithCargoMetadata,
  type CargoMetadataLoadResult,
  type CargoMetadataRunner,
  type CargoMetadataSuccess,
} from "./cargo-metadata.js";
import { extractRustImports, type RustExtractedImport } from "./extract.js";

function hasRustExtension(filePath: string): boolean {
  const lower = filePath.toLowerCase().replaceAll("\\", "/");
  return RUST_EXTENSIONS.some((ext) => lower.endsWith(ext));
}

export interface RustAnalyzerOptions {
  /**
   * When true (default), try `cargo metadata --no-deps --offline` for crate-root
   * resolution. When false, stay on level-1 syntax-aware extraction only.
   */
  cargoMetadata?: boolean;
  /** Injectable cargo runner for tests. */
  cargoMetadataRunner?: CargoMetadataRunner;
}

async function resolveCandidates(
  items: RustExtractedImport[],
  content: FileContentProvider,
  filePath: string,
  metadata: CargoMetadataSuccess | undefined,
): Promise<AnalyzedFile["imports"]> {
  const imports: AnalyzedFile["imports"] = [];
  for (const item of items) {
    const reference = { ...item.reference };
    const candidates: string[] = [];
    const seen = new Set<string>();
    const pushAll = (values: readonly string[] | undefined): void => {
      if (values === undefined) {
        return;
      }
      for (const value of values) {
        if (!seen.has(value)) {
          seen.add(value);
          candidates.push(value);
        }
      }
    };

    if (metadata !== undefined) {
      pushAll(resolveWithCargoMetadata(item.reference.specifier, filePath, metadata));
    }
    pushAll(item.resolveCandidates);

    if (candidates.length > 0) {
      for (const candidate of candidates) {
        try {
          if (await content.exists(candidate)) {
            reference.resolvedPath = candidate;
            break;
          }
        } catch {
          // try next candidate
        }
      }
      // Leave unresolved when no candidate exists. Inventing a path creates false
      // import edges for architecture / circular-dependency rules.
    }
    imports.push(reference);
  }
  return imports;
}

async function analyzeRustFile(
  repositoryRoot: string,
  filePath: string,
  content: FileContentProvider,
  metadata: CargoMetadataSuccess | undefined,
  sharedDiagnostics: AnalyzerDiagnostic[] | undefined,
): Promise<AnalyzedFile> {
  void repositoryRoot;
  let source: string;
  try {
    const read = await content.readText(filePath);
    if (!read.ok) {
      const diagnostic: AnalyzerDiagnostic = {
        message: `Failed to read file: ${read.message}`,
        severity: "error",
      };
      return {
        filePath,
        languageId: "rust",
        imports: [],
        diagnostics: [diagnostic],
      };
    }
    source = read.content;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return {
      filePath,
      languageId: "rust",
      imports: [],
      diagnostics: [
        {
          message: `Failed to read file: ${message}`,
          severity: "error",
        },
      ],
    };
  }

  try {
    const extracted = extractRustImports(source, filePath);
    const imports = await resolveCandidates(extracted, content, filePath, metadata);
    const diagnostics =
      sharedDiagnostics !== undefined && sharedDiagnostics.length > 0
        ? [...sharedDiagnostics]
        : undefined;
    return {
      filePath,
      languageId: "rust",
      imports,
      ...(diagnostics !== undefined ? { diagnostics } : {}),
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return {
      filePath,
      languageId: "rust",
      imports: [],
      diagnostics: [
        {
          message: `Failed to analyze file: ${message}`,
          severity: "error",
        },
      ],
    };
  }
}

async function loadOptionalCargoMetadata(
  repositoryRoot: string,
  filePaths: readonly string[],
  content: FileContentProvider,
  options: RustAnalyzerOptions,
): Promise<{ metadata?: CargoMetadataSuccess; diagnostics: AnalyzerDiagnostic[] }> {
  if (options.cargoMetadata === false) {
    return { diagnostics: [] };
  }

  const manifestDir = await findCargoManifestDir({
    repositoryRoot,
    filePaths,
    exists: async (repoRelativePath) => {
      try {
        return await content.exists(repoRelativePath);
      } catch {
        return false;
      }
    },
  });

  if (manifestDir === undefined) {
    return { diagnostics: [] };
  }

  // cargo metadata always reads a filesystem tree. Working-tree checks use the
  // repository root. Snapshot checks materialize index/HEAD bytes so dirty
  // working-tree crates cannot change crate-root resolution.
  let metadataRoot = repositoryRoot;
  if (content.source !== "working-tree") {
    try {
      metadataRoot = await materializeSnapshotToTemp(content);
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error);
      return {
        diagnostics: [
          {
            message: `Cargo metadata unavailable (snapshot materialize failed: ${detail}); using level-1 syntax-aware resolution only.`,
            severity: "warning",
          },
        ],
      };
    }
  }

  const loaded: CargoMetadataLoadResult = await loadCargoMetadata({
    repositoryRoot: metadataRoot,
    manifestDir,
    ...(options.cargoMetadataRunner !== undefined ? { runner: options.cargoMetadataRunner } : {}),
  });

  if (!loaded.ok) {
    return { diagnostics: [loaded.diagnostic] };
  }
  return { metadata: loaded, diagnostics: [] };
}

/**
 * Rust analyzer (level 2 when Cargo is available offline): syntax-aware extraction
 * plus optional `cargo metadata --no-deps --offline` crate-root resolution.
 * Falls back to level 1 with a warning diagnostic when Cargo/metadata is unavailable.
 */
export class RustAnalyzer implements LanguageAnalyzer {
  readonly id = "rust";
  readonly extensions = RUST_EXTENSIONS;
  private readonly options: RustAnalyzerOptions;

  constructor(options: RustAnalyzerOptions = {}) {
    this.options = options;
  }

  supports(filePath: string): boolean {
    return hasRustExtension(filePath);
  }

  async analyze(request: AnalyzeRequest): Promise<AnalysisResult> {
    const content = request.content ?? createWorkingTreeContentProvider(request.repositoryRoot);
    const rustFiles = request.filePaths.filter((filePath) => this.supports(filePath));
    const { metadata, diagnostics: cargoDiagnostics } = await loadOptionalCargoMetadata(
      request.repositoryRoot,
      rustFiles,
      content,
      this.options,
    );

    const files: AnalyzedFile[] = [];
    let attachedCargoDiagnostic = false;
    for (const filePath of rustFiles) {
      const shared =
        !attachedCargoDiagnostic && cargoDiagnostics.length > 0 ? cargoDiagnostics : undefined;
      if (shared !== undefined) {
        attachedCargoDiagnostic = true;
      }
      files.push(
        await analyzeRustFile(request.repositoryRoot, filePath, content, metadata, shared),
      );
    }
    files.sort((a, b) => a.filePath.localeCompare(b.filePath));
    return { files };
  }
}

export const rustAnalyzer = new RustAnalyzer();

/**
 * Build a RustAnalyzer from optional `languages.rust` config.
 */
export function rustAnalyzerFromLanguages(
  languages: Record<string, unknown> | undefined,
  extras: Pick<RustAnalyzerOptions, "cargoMetadataRunner"> = {},
): RustAnalyzer {
  return new RustAnalyzer({
    cargoMetadata: cargoMetadataEnabledFromLanguages(languages),
    ...(extras.cargoMetadataRunner !== undefined
      ? { cargoMetadataRunner: extras.cargoMetadataRunner }
      : {}),
  });
}
