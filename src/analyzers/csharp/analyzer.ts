import {
  createWorkingTreeContentProvider,
  listSnapshotFiles,
  type FileContentProvider,
} from "../../git/content.js";
import { CSHARP_EXTENSIONS } from "../detect-language.js";
import { analyzeTextSourceFile } from "../shared/analyze-text-source.js";
import { firstExistingPath } from "../shared/existing-path.js";
import type { AnalysisResult, AnalyzeRequest, LanguageAnalyzer } from "../types.js";
import {
  csharpNamespaceDirectoryCandidates,
  csharpNamespaceFileCandidates,
  csharpUsingCandidates,
  extractCsharpImports,
} from "./extract.js";

function hasCsharpExtension(filePath: string): boolean {
  const lower = filePath.toLowerCase().replaceAll("\\", "/");
  return CSHARP_EXTENSIONS.some((ext) => lower.endsWith(ext));
}

function isCsharpSource(filePath: string): boolean {
  return filePath.toLowerCase().endsWith(".cs");
}

function isLikelyTestFile(filePath: string): boolean {
  const base = filePath.replaceAll("\\", "/").split("/").pop() ?? filePath;
  return /tests?\.cs$/i.test(base);
}

function pickNamespaceSource(files: readonly string[], directory: string): string | undefined {
  const prefix = `${directory}/`;
  const matches = files
    .map((entry) => entry.replaceAll("\\", "/"))
    .filter((entry) => entry.startsWith(prefix) && isCsharpSource(entry))
    .sort((a, b) => a.localeCompare(b));
  const nonTest = matches.filter((entry) => !isLikelyTestFile(entry));
  return nonTest[0] ?? matches[0];
}

/**
 * Resolve a using to project source: type file first, then namespace directory.
 * BCL usings stay unresolved unless the snapshot actually contains matching source.
 */
export async function resolveCsharpUsingInSnapshot(
  content: FileContentProvider,
  specifier: string,
  snapshotFiles: readonly string[],
): Promise<string | undefined> {
  const typeHit = await firstExistingPath(content, csharpUsingCandidates(specifier));
  if (typeHit !== undefined) {
    return typeHit;
  }

  const fileHit = await firstExistingPath(content, csharpNamespaceFileCandidates(specifier));
  if (fileHit !== undefined) {
    return fileHit;
  }

  for (const directory of csharpNamespaceDirectoryCandidates(specifier)) {
    const nested = pickNamespaceSource(snapshotFiles, directory);
    if (nested !== undefined) {
      return nested;
    }
  }
  return undefined;
}

/**
 * C# analyzer that prefers the first source-root candidate present in the snapshot.
 * Namespace-only usings resolve when the namespace maps to in-repo `.cs` files.
 */
export class CsharpAnalyzer implements LanguageAnalyzer {
  readonly id = "csharp";
  readonly extensions = CSHARP_EXTENSIONS;

  supports(filePath: string): boolean {
    return hasCsharpExtension(filePath);
  }

  async analyze(request: AnalyzeRequest): Promise<AnalysisResult> {
    const content = request.content ?? createWorkingTreeContentProvider(request.repositoryRoot);
    let snapshotFiles: string[] | undefined;
    const files = [];
    for (const filePath of request.filePaths) {
      if (!this.supports(filePath)) {
        continue;
      }
      const analyzed = await analyzeTextSourceFile({
        repositoryRoot: request.repositoryRoot,
        filePath,
        languageId: this.id,
        extractImports: extractCsharpImports,
        content,
      });
      for (const reference of analyzed.imports) {
        snapshotFiles ??= await listSnapshotFiles(content);
        const existing = await resolveCsharpUsingInSnapshot(
          content,
          reference.specifier,
          snapshotFiles,
        );
        if (existing !== undefined) {
          reference.resolvedPath = existing;
        }
      }
      files.push(analyzed);
    }
    files.sort((a, b) => a.filePath.localeCompare(b.filePath));
    return { files };
  }
}

export const csharpAnalyzer = new CsharpAnalyzer();
