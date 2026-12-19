import { readFile } from "node:fs/promises";
import path from "node:path";
import type { RuleContext } from "../core/types.js";
import { listSnapshotFilesMatchingGlobs } from "../git/content.js";
import { listFilesMatchingGlobs } from "../shared/repo-files.js";

/**
 * List files matching globs from the selected snapshot when a content provider
 * is present; otherwise walk the working tree (unit tests without Git).
 */
export async function listRuleFiles(
  context: RuleContext,
  patterns: readonly string[],
): Promise<string[]> {
  if (context.content !== undefined) {
    return listSnapshotFilesMatchingGlobs(context.content, patterns);
  }
  return listFilesMatchingGlobs(context.repositoryRoot, patterns);
}

/**
 * Read UTF-8 text for a repository-relative path from the selected snapshot
 * when a content provider is present; otherwise read the working tree.
 */
export async function readRuleText(
  context: RuleContext,
  repositoryRelativePath: string,
): Promise<{ ok: true; content: string } | { ok: false; message: string }> {
  if (context.content !== undefined) {
    const result = await context.content.readText(repositoryRelativePath);
    if (!result.ok) {
      return { ok: false, message: result.message };
    }
    return { ok: true, content: result.content };
  }
  try {
    const content = await readFile(
      path.resolve(context.repositoryRoot, repositoryRelativePath),
      "utf8",
    );
    return { ok: true, content };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return {
      ok: false,
      message: `Could not read "${repositoryRelativePath}": ${message}`,
    };
  }
}

/**
 * True when the path exists in the selected snapshot or, without a provider,
 * on the working tree.
 */
export async function rulePathExists(
  context: RuleContext,
  repositoryRelativePath: string,
): Promise<boolean> {
  if (context.content !== undefined) {
    return context.content.exists(repositoryRelativePath);
  }
  const read = await readRuleText(context, repositoryRelativePath);
  return read.ok;
}
