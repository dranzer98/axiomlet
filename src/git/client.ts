import type { ChangeSet } from "../core/types.js";
import { assertSafeGitRevision } from "./content.js";
import { GitError, runGit } from "./exec.js";
import { mergeChangedFiles, parseNameStatusZ, parseNulPathsAsAdded } from "./parse-name-status.js";
import type { GitChangeOptions, GitClient, GitCommitSubjectOptions } from "./types.js";

/**
 * Resolve the Git toplevel directory for a working directory.
 */
export async function getRepositoryRoot(cwd: string): Promise<string> {
  const toplevel = (await runGit({ cwd, args: ["rev-parse", "--show-toplevel"] })).trim();
  if (toplevel.length === 0) {
    throw new GitError("git rev-parse --show-toplevel returned empty output", 0, "");
  }
  return toplevel;
}

async function ensureRefExists(cwd: string, ref: string): Promise<void> {
  assertSafeGitRevision(ref);
  try {
    await runGit({ cwd, args: ["rev-parse", "--verify", `${ref}^{commit}`] });
  } catch (error) {
    if (error instanceof GitError) {
      throw new GitError(
        `Unknown or invalid Git base reference "${ref}".`,
        error.exitCode,
        error.stderr,
      );
    }
    throw error;
  }
}

/**
 * Read-only Git client that never mutates the working tree.
 */
export class SystemGitClient implements GitClient {
  async getChangedFiles(options: GitChangeOptions): Promise<ChangeSet> {
    const repositoryRoot = await getRepositoryRoot(options.repositoryRoot);

    if (options.staged === true && options.baseRef !== undefined) {
      throw new GitError("Options staged and baseRef cannot be used together.", null, "");
    }

    // -M / -C: rename and copy detection. Copies are reported as added at the destination
    // (see parseNameStatusZ). No config flag: detection is always on for name-status diffs.
    if (options.staged === true) {
      const stdout = await runGit({
        cwd: repositoryRoot,
        args: ["diff", "--cached", "--name-status", "-z", "-M", "-C"],
      });
      const changeSet: ChangeSet = {
        files: parseNameStatusZ(stdout),
        staged: true,
      };
      return changeSet;
    }

    if (options.baseRef !== undefined) {
      await ensureRefExists(repositoryRoot, options.baseRef);
      const stdout = await runGit({
        cwd: repositoryRoot,
        args: ["diff", "--name-status", "-z", "-M", "-C", `${options.baseRef}...HEAD`],
      });
      return {
        files: parseNameStatusZ(stdout),
        baseRef: options.baseRef,
      };
    }

    // Default: staged + unstaged vs HEAD, plus untracked files.
    const diffStdout = await runGit({
      cwd: repositoryRoot,
      args: ["diff", "--name-status", "-z", "-M", "-C", "HEAD"],
    });
    const tracked = parseNameStatusZ(diffStdout);

    const untrackedStdout = await runGit({
      cwd: repositoryRoot,
      args: ["ls-files", "--others", "--exclude-standard", "-z"],
    });
    const untracked = parseNulPathsAsAdded(untrackedStdout);

    return {
      files: mergeChangedFiles(tracked, untracked),
    };
  }

  async getCommitSubjects(options: GitCommitSubjectOptions): Promise<string[]> {
    const repositoryRoot = await getRepositoryRoot(options.repositoryRoot);
    await ensureRefExists(repositoryRoot, options.baseRef);
    const stdout = await runGit({
      cwd: repositoryRoot,
      args: ["log", "--format=%s", "--reverse", `${options.baseRef}...HEAD`],
      allowEmpty: true,
    });
    if (stdout.length === 0) {
      return [];
    }
    return stdout
      .split("\n")
      .map((line) => line.replace(/\r$/, ""))
      .filter((line) => line.length > 0);
  }
}

export const defaultGitClient: GitClient = new SystemGitClient();

export { GitError };
