import path from "node:path";
import {
  createWorkingTreeContentProvider,
  listSnapshotFilesMatchingGlobs,
  type FileContentProvider,
} from "../../git/content.js";
import { GO_EXTENSIONS } from "../detect-language.js";
import { analyzeTextSourceFile } from "../shared/analyze-text-source.js";
import type { AnalysisResult, AnalyzeRequest, LanguageAnalyzer } from "../types.js";
import { extractGoImports } from "./extract.js";

function hasGoExtension(filePath: string): boolean {
  const lower = filePath.toLowerCase().replaceAll("\\", "/");
  return GO_EXTENSIONS.some((ext) => lower.endsWith(ext));
}

async function resolveGoPackageFile(
  content: FileContentProvider,
  resolvedPath: string,
): Promise<string> {
  const normalized = resolvedPath.replaceAll("\\", "/");
  if (normalized.toLowerCase().endsWith(".go")) {
    return normalized;
  }
  try {
    if (await content.exists(`${normalized}.go`)) {
      return `${normalized}.go`;
    }
  } catch {
    // fall through to package directory listing
  }

  let listed: string[];
  try {
    listed = await listSnapshotFilesMatchingGlobs(content, [`${normalized}/*.go`]);
  } catch {
    return normalized;
  }
  const packageFiles = listed
    .map((entry) => entry.replaceAll("\\", "/"))
    .filter(
      (entry) => path.posix.dirname(entry) === normalized && entry.toLowerCase().endsWith(".go"),
    )
    .sort((a, b) => a.localeCompare(b));
  const nonTest = packageFiles.filter((entry) => !entry.toLowerCase().endsWith("_test.go"));
  return nonTest[0] ?? packageFiles[0] ?? normalized;
}

/**
 * Go analyzer that maps relative package imports to a concrete .go file when present.
 */
export class GoAnalyzer implements LanguageAnalyzer {
  readonly id = "go";
  readonly extensions = GO_EXTENSIONS;

  supports(filePath: string): boolean {
    return hasGoExtension(filePath);
  }

  async analyze(request: AnalyzeRequest): Promise<AnalysisResult> {
    const content = request.content ?? createWorkingTreeContentProvider(request.repositoryRoot);
    const files = [];
    for (const filePath of request.filePaths) {
      if (!this.supports(filePath)) {
        continue;
      }
      const analyzed = await analyzeTextSourceFile({
        repositoryRoot: request.repositoryRoot,
        filePath,
        languageId: this.id,
        extractImports: extractGoImports,
        content,
      });
      for (const reference of analyzed.imports) {
        if (reference.resolvedPath === undefined) {
          continue;
        }
        reference.resolvedPath = await resolveGoPackageFile(content, reference.resolvedPath);
      }
      files.push(analyzed);
    }
    files.sort((a, b) => a.filePath.localeCompare(b.filePath));
    return { files };
  }
}

export const goAnalyzer = new GoAnalyzer();
