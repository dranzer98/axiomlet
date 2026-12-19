/**
 * Snapshot-aware file content access for the selected Git change set.
 *
 * - staged checks read the index (`:path`)
 * - `--base` comparisons read `HEAD` (committed tip of the evaluated range)
 * - default / working-tree checks read the working tree
 * - trusted policy can be read from an arbitrary Git revision (`<rev>:path`)
 *
 * Used for analysis bytes, companion existence, policy `.axiomlet.yml` loads,
 * and generated-file stamp hashing. Never mutates the repository. Paths are
 * confined to the repository root.
 */

import { access, lstat, readFile, realpath } from "node:fs/promises";
import path from "node:path";
import type { ChangeSet } from "../core/types.js";
import { matchAnyGlob } from "../shared/glob.js";
import { listFilesMatchingGlobs } from "../shared/repo-files.js";
import { GitError, runGit, runGitBytes } from "./exec.js";

export type FileContentSource = "working-tree" | "index" | "head" | "revision";

export type FileContentFailureReason = "missing" | "binary" | "error";

export type FileContentReadResult =
  | { ok: true; content: string; source: FileContentSource }
  | {
      ok: false;
      reason: FileContentFailureReason;
      message: string;
      source: FileContentSource;
    };

export type FileContentBytesResult =
  | { ok: true; content: Buffer; source: FileContentSource }
  | {
      ok: false;
      reason: FileContentFailureReason;
      message: string;
      source: FileContentSource;
    };

export interface FileContentProvider {
  /** Which snapshot this provider reads. */
  readonly source: FileContentSource;
  /** Absolute repository root. */
  readonly repositoryRoot: string;
  /**
   * Git revision when `source` is `revision` or `head`.
   * `head` providers use `HEAD`. Working-tree and index providers omit this.
   */
  readonly revision?: string;
  /**
   * Read UTF-8 text for a repository-relative path from the selected snapshot.
   * Binary content yields `{ ok: false, reason: "binary" }`.
   */
  readText(repositoryRelativePath: string): Promise<FileContentReadResult>;
  /** True when the path exists in the selected snapshot. */
  exists(repositoryRelativePath: string): Promise<boolean>;
}

export interface CreateFileContentProviderOptions {
  repositoryRoot: string;
  changeSet: Pick<ChangeSet, "staged" | "baseRef">;
}

/**
 * Choose the content snapshot that matches how the change set was selected.
 */
export function contentSourceForChangeSet(
  changeSet: Pick<ChangeSet, "staged" | "baseRef">,
): FileContentSource {
  if (changeSet.staged === true) {
    return "index";
  }
  if (changeSet.baseRef !== undefined) {
    return "head";
  }
  return "working-tree";
}

/**
 * Normalize and confine a repository-relative path. Rejects absolute paths and `..`.
 */
export function normalizeRepositoryRelativePath(
  repositoryRoot: string,
  repositoryRelativePath: string,
): string {
  const trimmed = repositoryRelativePath.trim();
  if (trimmed.length === 0) {
    throw new GitError("Repository-relative path must be non-empty.", null, "");
  }
  const posix = trimmed.replaceAll("\\", "/");
  if (path.isAbsolute(trimmed) || path.posix.isAbsolute(posix)) {
    throw new GitError(`Refusing absolute path outside repository scope: ${trimmed}`, null, "");
  }
  const segments = posix.split("/");
  if (segments.some((segment) => segment === "..")) {
    throw new GitError(`Refusing path that escapes the repository: ${trimmed}`, null, "");
  }
  const root = path.resolve(repositoryRoot);
  const absolute = path.resolve(root, ...segments);
  const relative = path.relative(root, absolute);
  if (relative.startsWith("..") || path.isAbsolute(relative)) {
    throw new GitError(`Refusing path that escapes the repository: ${trimmed}`, null, "");
  }
  return relative.split(path.sep).join("/");
}

function looksBinary(buffer: Buffer): boolean {
  const sample = buffer.subarray(0, Math.min(buffer.length, 8000));
  return sample.includes(0);
}

/**
 * Reject revisions that could be parsed as git options or `rev:path` specs.
 */
export function assertSafeGitRevision(revision: string): void {
  const trimmed = revision.trim();
  if (trimmed.length === 0) {
    throw new GitError("Git revision must be non-empty.", null, "");
  }
  if (trimmed.startsWith("-")) {
    throw new GitError(`Refusing Git revision that looks like an option: "${revision}".`, null, "");
  }
  if (trimmed.includes(":")) {
    throw new GitError(`Refusing Git revision containing ":": "${revision}".`, null, "");
  }
}

function gitTreeish(source: Exclude<FileContentSource, "working-tree">, revision?: string): string {
  if (source === "index") {
    return "";
  }
  if (source === "head") {
    return "HEAD";
  }
  if (revision === undefined || revision.trim().length === 0) {
    throw new GitError("Revision content provider is missing a Git revision.", null, "");
  }
  return revision;
}

function gitObjectSpec(
  source: Exclude<FileContentSource, "working-tree">,
  relativePath: string,
  revision?: string,
): string {
  // Index stage 0 blob, or `<rev>:path`. Args are passed without a shell.
  if (source === "index") {
    return `:0:${relativePath}`;
  }
  return `${gitTreeish(source, revision)}:${relativePath}`;
}

async function pathStaysInsideRepository(
  repositoryRoot: string,
  absolutePath: string,
): Promise<boolean> {
  try {
    const rootReal = await realpath(repositoryRoot);
    const targetReal = await realpath(absolutePath);
    const relative = path.relative(rootReal, targetReal);
    return relative === "" || (!relative.startsWith("..") && !path.isAbsolute(relative));
  } catch {
    return false;
  }
}

async function workingTreeExists(repositoryRoot: string, relativePath: string): Promise<boolean> {
  const absolute = path.resolve(repositoryRoot, relativePath);
  try {
    const stats = await lstat(absolute);
    if (stats.isSymbolicLink() && !(await pathStaysInsideRepository(repositoryRoot, absolute))) {
      return false;
    }
    await access(absolute);
    return true;
  } catch {
    return false;
  }
}

async function gitObjectExists(
  repositoryRoot: string,
  source: Exclude<FileContentSource, "working-tree">,
  relativePath: string,
  revision?: string,
): Promise<boolean> {
  const result = await runGitBytes({
    cwd: repositoryRoot,
    args: ["cat-file", "-e", gitObjectSpec(source, relativePath, revision)],
    allowFailure: true,
    allowEmpty: true,
  });
  return result.exitCode === 0;
}

async function readWorkingTreeText(
  repositoryRoot: string,
  relativePath: string,
): Promise<FileContentReadResult> {
  const absolute = path.resolve(repositoryRoot, relativePath);
  try {
    const stats = await lstat(absolute);
    if (stats.isSymbolicLink() && !(await pathStaysInsideRepository(repositoryRoot, absolute))) {
      return {
        ok: false,
        reason: "error",
        message: `Refusing to follow symlink "${relativePath}" outside the repository.`,
        source: "working-tree",
      };
    }
    const buffer = await readFile(absolute);
    if (looksBinary(buffer)) {
      return {
        ok: false,
        reason: "binary",
        message: `File "${relativePath}" appears to be binary and cannot be analyzed as text.`,
        source: "working-tree",
      };
    }
    return { ok: true, content: buffer.toString("utf8"), source: "working-tree" };
  } catch (error) {
    const err = error as NodeJS.ErrnoException;
    if (err.code === "ENOENT") {
      return {
        ok: false,
        reason: "missing",
        message: `File "${relativePath}" does not exist in the working tree.`,
        source: "working-tree",
      };
    }
    const message = error instanceof Error ? error.message : String(error);
    return {
      ok: false,
      reason: "error",
      message: `Failed to read "${relativePath}" from the working tree: ${message}`,
      source: "working-tree",
    };
  }
}

async function readGitObjectText(
  repositoryRoot: string,
  source: Exclude<FileContentSource, "working-tree">,
  relativePath: string,
  revision?: string,
): Promise<FileContentReadResult> {
  const result = await runGitBytes({
    cwd: repositoryRoot,
    args: ["show", gitObjectSpec(source, relativePath, revision)],
    allowFailure: true,
    allowEmpty: true,
  });
  if (result.exitCode !== 0) {
    const stderr = result.stderr.trim();
    const missing =
      /exists on disk/i.test(stderr) ||
      /does not exist/i.test(stderr) ||
      /pathspec/i.test(stderr) ||
      /invalid object/i.test(stderr) ||
      /Not a valid object name/i.test(stderr) ||
      result.exitCode === 128;
    return {
      ok: false,
      reason: missing ? "missing" : "error",
      message:
        stderr.length > 0
          ? `Failed to read "${relativePath}" from the ${source} snapshot: ${stderr}`
          : `File "${relativePath}" is not available in the ${source} snapshot.`,
      source,
    };
  }
  if (looksBinary(result.stdout)) {
    return {
      ok: false,
      reason: "binary",
      message: `File "${relativePath}" appears to be binary in the ${source} snapshot and cannot be analyzed as text.`,
      source,
    };
  }
  return { ok: true, content: result.stdout.toString("utf8"), source };
}

class SnapshotFileContentProvider implements FileContentProvider {
  readonly source: FileContentSource;
  readonly repositoryRoot: string;
  readonly revision?: string;

  constructor(repositoryRoot: string, source: FileContentSource, revision?: string) {
    this.repositoryRoot = path.resolve(repositoryRoot);
    this.source = source;
    if (source === "head") {
      this.revision = "HEAD";
    } else if (source === "revision") {
      if (revision === undefined) {
        throw new GitError("Revision content provider requires a Git revision.", null, "");
      }
      assertSafeGitRevision(revision);
      this.revision = revision;
    }
  }

  async readText(repositoryRelativePath: string): Promise<FileContentReadResult> {
    let relative: string;
    try {
      relative = normalizeRepositoryRelativePath(this.repositoryRoot, repositoryRelativePath);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      return { ok: false, reason: "error", message, source: this.source };
    }
    if (this.source === "working-tree") {
      return readWorkingTreeText(this.repositoryRoot, relative);
    }
    return readGitObjectText(this.repositoryRoot, this.source, relative, this.revision);
  }

  async exists(repositoryRelativePath: string): Promise<boolean> {
    let relative: string;
    try {
      relative = normalizeRepositoryRelativePath(this.repositoryRoot, repositoryRelativePath);
    } catch {
      // Align with readText: bad paths are non-existent, not thrown.
      return false;
    }
    if (this.source === "working-tree") {
      return workingTreeExists(this.repositoryRoot, relative);
    }
    return gitObjectExists(this.repositoryRoot, this.source, relative, this.revision);
  }
}

/**
 * Build a content provider for the change-set selection mode.
 */
export function createFileContentProvider(
  options: CreateFileContentProviderOptions,
): FileContentProvider {
  const source = contentSourceForChangeSet(options.changeSet);
  return new SnapshotFileContentProvider(options.repositoryRoot, source);
}

/**
 * Working-tree-only provider (default for unit tests that do not involve Git snapshots).
 */
export function createWorkingTreeContentProvider(repositoryRoot: string): FileContentProvider {
  return new SnapshotFileContentProvider(repositoryRoot, "working-tree");
}

/**
 * Read files from a named Git revision (`<rev>:path`). Used for trusted policy.
 */
export function createRevisionContentProvider(
  repositoryRoot: string,
  revision: string,
): FileContentProvider {
  return new SnapshotFileContentProvider(repositoryRoot, "revision", revision);
}

/**
 * Convenience: resolve text or throw a clear diagnostic Error.
 * Prefer `readText` when callers need structured failure reasons.
 */
export async function readSnapshotTextOrThrow(
  provider: FileContentProvider,
  repositoryRelativePath: string,
): Promise<string> {
  const result = await provider.readText(repositoryRelativePath);
  if (!result.ok) {
    throw new Error(result.message);
  }
  return result.content;
}

/**
 * Read raw bytes from the selected snapshot (no binary rejection).
 * Used for deterministic stamp hashing of inputs and outputs.
 */
export async function readSnapshotBytes(
  provider: FileContentProvider,
  repositoryRelativePath: string,
): Promise<FileContentBytesResult> {
  let relative: string;
  try {
    relative = normalizeRepositoryRelativePath(provider.repositoryRoot, repositoryRelativePath);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return { ok: false, reason: "error", message, source: provider.source };
  }
  if (provider.source === "working-tree") {
    return readWorkingTreeBytes(provider.repositoryRoot, relative);
  }
  return readGitObjectBytes(provider.repositoryRoot, provider.source, relative, provider.revision);
}

async function readWorkingTreeBytes(
  repositoryRoot: string,
  relativePath: string,
): Promise<FileContentBytesResult> {
  const absolute = path.resolve(repositoryRoot, relativePath);
  try {
    const stats = await lstat(absolute);
    if (stats.isSymbolicLink() && !(await pathStaysInsideRepository(repositoryRoot, absolute))) {
      return {
        ok: false,
        reason: "error",
        message: `Refusing to follow symlink "${relativePath}" outside the repository.`,
        source: "working-tree",
      };
    }
    const buffer = await readFile(absolute);
    return { ok: true, content: buffer, source: "working-tree" };
  } catch (error) {
    const err = error as NodeJS.ErrnoException;
    if (err.code === "ENOENT") {
      return {
        ok: false,
        reason: "missing",
        message: `File "${relativePath}" does not exist in the working tree.`,
        source: "working-tree",
      };
    }
    const message = error instanceof Error ? error.message : String(error);
    return {
      ok: false,
      reason: "error",
      message: `Failed to read "${relativePath}" from the working tree: ${message}`,
      source: "working-tree",
    };
  }
}

async function readGitObjectBytes(
  repositoryRoot: string,
  source: Exclude<FileContentSource, "working-tree">,
  relativePath: string,
  revision?: string,
): Promise<FileContentBytesResult> {
  const result = await runGitBytes({
    cwd: repositoryRoot,
    args: ["show", gitObjectSpec(source, relativePath, revision)],
    allowFailure: true,
    allowEmpty: true,
  });
  if (result.exitCode !== 0) {
    const stderr = result.stderr.trim();
    const missing =
      /exists on disk/i.test(stderr) ||
      /does not exist/i.test(stderr) ||
      /pathspec/i.test(stderr) ||
      /invalid object/i.test(stderr) ||
      /Not a valid object name/i.test(stderr) ||
      result.exitCode === 128;
    return {
      ok: false,
      reason: missing ? "missing" : "error",
      message:
        stderr.length > 0
          ? `Failed to read "${relativePath}" from the ${source} snapshot: ${stderr}`
          : `File "${relativePath}" is not available in the ${source} snapshot.`,
      source,
    };
  }
  return { ok: true, content: result.stdout, source };
}

function parseNulSeparatedPaths(stdout: string): string[] {
  if (stdout.length === 0) {
    return [];
  }
  return stdout
    .split("\0")
    .map((entry) => entry.replaceAll("\\", "/"))
    .filter((entry) => entry.length > 0);
}

/**
 * List every file path present in the selected snapshot.
 * Working-tree listings include untracked files (same walk as disk globs).
 * Index and HEAD listings use read-only Git (`ls-files` / `ls-tree`).
 */
export async function listSnapshotFiles(provider: FileContentProvider): Promise<string[]> {
  if (provider.source === "working-tree") {
    return listFilesMatchingGlobs(provider.repositoryRoot, ["**/*"]);
  }
  if (provider.source === "index") {
    const stdout = await runGit({
      cwd: provider.repositoryRoot,
      args: ["ls-files", "-z"],
      allowEmpty: true,
    });
    return parseNulSeparatedPaths(stdout).sort((a, b) => a.localeCompare(b));
  }
  const treeish = provider.source === "head" ? "HEAD" : provider.revision;
  if (treeish === undefined || treeish.length === 0) {
    throw new GitError("Revision content provider is missing a Git revision.", null, "");
  }
  const stdout = await runGit({
    cwd: provider.repositoryRoot,
    args: ["ls-tree", "-r", "--name-only", "-z", treeish],
    allowEmpty: true,
  });
  return parseNulSeparatedPaths(stdout).sort((a, b) => a.localeCompare(b));
}

/**
 * List repository-relative files that match any of the given globs in the
 * selected snapshot (not always the working tree).
 */
export async function listSnapshotFilesMatchingGlobs(
  provider: FileContentProvider,
  patterns: readonly string[],
): Promise<string[]> {
  if (provider.source === "working-tree") {
    return listFilesMatchingGlobs(provider.repositoryRoot, patterns);
  }

  const candidates = new Set(await listSnapshotFiles(provider));
  for (const pattern of patterns) {
    if (!/[*?]/.test(pattern)) {
      const normalized = pattern.replaceAll("\\", "/");
      if (await provider.exists(normalized)) {
        candidates.add(normalized);
      }
    }
  }

  return [...candidates]
    .filter((filePath) => matchAnyGlob(patterns, filePath))
    .sort((a, b) => a.localeCompare(b));
}

/** Re-export runGit for tests that assert allowlisting still works. */
export { runGit };
