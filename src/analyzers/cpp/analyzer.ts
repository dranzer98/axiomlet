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
   */
  compileCommandsPath?: string;
  /** Extra include directories (repo-relative). */
  includePaths?: readonly string[];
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
    if (options.compileCommandsPath !== undefined) {
      const fromCompile = await includePathsFromCompileCommands(
        repositoryRoot,
        filePath,
        options.compileCommandsPath,
        content,
      );
      includePaths.push(...fromCompile);
    }
    const extracted = extractCppImports(source, filePath, {
      includePaths: [...new Set(includePaths)],
    });
    return {
      filePath,
      languageId: "cpp",
      imports: await resolveCppImports(extracted, content),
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
 * C++ analyzer (level 1): `#include` extraction with honest unresolved angle includes.
 * Optional offline `compile_commands.json` for `-I` resolution. No libclang/LLVM.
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
    const files: AnalyzedFile[] = [];
    for (const filePath of request.filePaths) {
      if (!this.supports(filePath)) {
        continue;
      }
      files.push(await analyzeCppFile(request.repositoryRoot, filePath, content, this.options));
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
  const cpp = languages?.["cpp"];
  let includePaths: string[] | undefined;
  if (typeof cpp === "object" && cpp !== null && !Array.isArray(cpp)) {
    const raw = (cpp as Record<string, unknown>)["includePaths"];
    if (Array.isArray(raw)) {
      includePaths = raw.filter((entry): entry is string => typeof entry === "string");
    }
  }
  return new CppAnalyzer({
    ...(compileCommandsPath !== undefined ? { compileCommandsPath } : {}),
    ...(includePaths !== undefined ? { includePaths } : {}),
  });
}
