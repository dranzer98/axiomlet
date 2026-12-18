import type { FileContentProvider } from "../../git/content.js";
import { createWorkingTreeContentProvider } from "../../git/content.js";
import { CPP_EXTENSIONS } from "../detect-language.js";
import type {
  AnalyzeRequest,
  AnalysisResult,
  AnalyzedFile,
  AnalyzerDiagnostic,
  LanguageAnalyzer,
} from "../types.js";
import {
  explicitCompileCommandsFromLanguages,
  includePathsFromCompileCommands,
  includePathsFromLanguages,
  resolveCompileCommandsPath,
} from "./compile-commands.js";
import { extractCppImports, type CppExtractedImport } from "./extract.js";

function hasCppExtension(filePath: string): boolean {
  const lower = filePath.toLowerCase().replaceAll("\\", "/");
  return CPP_EXTENSIONS.some((ext) => lower.endsWith(ext));
}

export interface CppAnalyzerOptions {
  /**
   * Optional repository-relative path to `compile_commands.json`.
   * When set, angle includes may resolve via `-I` directories (still offline).
   * When omitted, the analyzer auto-discovers `compile_commands.json` at the
   * repository root when present.
   */
  compileCommandsPath?: string;
  /** Extra include directories (repo-relative). */
  includePaths?: readonly string[];
  /**
   * When false, skip auto-discovery of repo-root `compile_commands.json`.
   * Explicit `compileCommandsPath` is still honored.
   */
  autoDiscoverCompileCommands?: boolean;
}

async function resolveCppImports(
  items: CppExtractedImport[],
  content: FileContentProvider,
): Promise<AnalyzedFile["imports"]> {
  const imports: AnalyzedFile["imports"] = [];
  for (const item of items) {
    const reference = { ...item.reference };
    if (item.resolveCandidates !== undefined) {
      for (const candidate of item.resolveCandidates) {
        try {
          if (await content.exists(candidate)) {
            reference.resolvedPath = candidate;
            break;
          }
        } catch {
          // try next
        }
      }
    }
    imports.push(reference);
  }
  return imports;
}

async function analyzeCppFile(
  repositoryRoot: string,
  filePath: string,
  content: FileContentProvider,
  options: CppAnalyzerOptions,
  compileCommandsPath: string | undefined,
  sharedDiagnostics: AnalyzerDiagnostic[] | undefined,
): Promise<AnalyzedFile> {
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
        languageId: "cpp",
        imports: [],
        diagnostics: [diagnostic],
      };
    }
    source = read.content;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return {
      filePath,
      languageId: "cpp",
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
    const includePaths = [...(options.includePaths ?? [])];
    const diagnostics: AnalyzerDiagnostic[] = [...(sharedDiagnostics ?? [])];
    if (compileCommandsPath !== undefined) {
      const fromCompile = await includePathsFromCompileCommands(
        repositoryRoot,
        filePath,
        compileCommandsPath,
        content,
      );
      includePaths.push(...fromCompile.includePaths);
      diagnostics.push(...fromCompile.diagnostics);
    }
    const extracted = extractCppImports(source, filePath, {
      includePaths: [...new Set(includePaths)],
    });
    return {
      filePath,
      languageId: "cpp",
      imports: await resolveCppImports(extracted, content),
      ...(diagnostics.length > 0 ? { diagnostics } : {}),
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return {
      filePath,
      languageId: "cpp",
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

/**
 * C++ analyzer (level 2 when compile DB / includePaths are available): `#include`
 * extraction with offline `compile_commands.json` and configured include paths.
 * No libclang/LLVM. Falls back to level-1 unresolved angle includes when no paths apply.
 */
export class CppAnalyzer implements LanguageAnalyzer {
  readonly id = "cpp";
  readonly extensions = CPP_EXTENSIONS;
  private readonly options: CppAnalyzerOptions;

  constructor(options: CppAnalyzerOptions = {}) {
    this.options = options;
  }

  supports(filePath: string): boolean {
    return hasCppExtension(filePath);
  }

  async analyze(request: AnalyzeRequest): Promise<AnalysisResult> {
    const content = request.content ?? createWorkingTreeContentProvider(request.repositoryRoot);
    const cppFiles = request.filePaths.filter((filePath) => this.supports(filePath));

    let compileCommandsPath = this.options.compileCommandsPath;
    const sharedDiagnostics: AnalyzerDiagnostic[] = [];
    if (compileCommandsPath !== undefined || this.options.autoDiscoverCompileCommands !== false) {
      const resolved = await resolveCompileCommandsPath({
        ...(compileCommandsPath !== undefined ? { explicitPath: compileCommandsPath } : {}),
        content,
      });
      compileCommandsPath = resolved.path;
      sharedDiagnostics.push(...resolved.diagnostics);
    }

    const files: AnalyzedFile[] = [];
    let attachedShared = false;
    for (const filePath of cppFiles) {
      const shared =
        !attachedShared && sharedDiagnostics.length > 0 ? sharedDiagnostics : undefined;
      if (shared !== undefined) {
        attachedShared = true;
      }
      files.push(
        await analyzeCppFile(
          request.repositoryRoot,
          filePath,
          content,
          this.options,
          compileCommandsPath,
          shared,
        ),
      );
    }
    files.sort((a, b) => a.filePath.localeCompare(b.filePath));
    return { files };
  }
}

export const cppAnalyzer = new CppAnalyzer();

/**
 * Build a CppAnalyzer from optional `languages.cpp` config.
 */
export function cppAnalyzerFromLanguages(
  languages: Record<string, unknown> | undefined,
): CppAnalyzer {
  const compileCommandsPath = explicitCompileCommandsFromLanguages(languages);
  const includePaths = includePathsFromLanguages(languages);
  return new CppAnalyzer({
    ...(compileCommandsPath !== undefined ? { compileCommandsPath } : {}),
    ...(includePaths !== undefined ? { includePaths } : {}),
  });
}
