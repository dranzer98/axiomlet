import type { FileContentProvider } from "../../git/content.js";
import { createWorkingTreeContentProvider } from "../../git/content.js";
import { RUST_EXTENSIONS } from "../detect-language.js";
import type {
  AnalyzeRequest,
  AnalysisResult,
  AnalyzedFile,
  AnalyzerDiagnostic,
  LanguageAnalyzer,
} from "../types.js";
import { extractRustImports, type RustExtractedImport } from "./extract.js";

function hasRustExtension(filePath: string): boolean {
  const lower = filePath.toLowerCase().replaceAll("\\", "/");
  return RUST_EXTENSIONS.some((ext) => lower.endsWith(ext));
}

async function resolveCandidates(
  items: RustExtractedImport[],
  content: FileContentProvider,
): Promise<AnalyzedFile["imports"]> {
  const imports: AnalyzedFile["imports"] = [];
  for (const item of items) {
    const reference = { ...item.reference };
    if (item.resolveCandidates !== undefined && item.resolveCandidates.length > 0) {
      for (const candidate of item.resolveCandidates) {
        try {
          if (await content.exists(candidate)) {
            reference.resolvedPath = candidate;
            break;
          }
        } catch {
          // try next candidate
        }
      }
      // Prefer the first candidate as a best-effort path when nothing exists yet.
      if (reference.resolvedPath === undefined) {
        const fallback = item.resolveCandidates[0];
        if (fallback !== undefined) {
          reference.resolvedPath = fallback;
        }
      }
    }
    imports.push(reference);
  }
  return imports;
}

async function analyzeRustFile(
  repositoryRoot: string,
  filePath: string,
  content: FileContentProvider,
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
    return {
      filePath,
      languageId: "rust",
      imports: await resolveCandidates(extracted, content),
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

/**
 * Rust analyzer (level 1): syntax-aware `use` / `mod` / `extern crate` extraction.
 * Not full rustc or Cargo resolution.
 */
export class RustAnalyzer implements LanguageAnalyzer {
  readonly id = "rust";
  readonly extensions = RUST_EXTENSIONS;

  supports(filePath: string): boolean {
    return hasRustExtension(filePath);
  }

  async analyze(request: AnalyzeRequest): Promise<AnalysisResult> {
    const content = request.content ?? createWorkingTreeContentProvider(request.repositoryRoot);
    const files: AnalyzedFile[] = [];
    for (const filePath of request.filePaths) {
      if (!this.supports(filePath)) {
        continue;
      }
      files.push(await analyzeRustFile(request.repositoryRoot, filePath, content));
    }
    files.sort((a, b) => a.filePath.localeCompare(b.filePath));
    return { files };
  }
}

export const rustAnalyzer = new RustAnalyzer();
