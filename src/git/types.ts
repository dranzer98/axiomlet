/**
 * Git integration contracts.
 */

import type { ChangeSet } from "../core/types.js";

export interface GitChangeOptions {
  repositoryRoot: string;
  /** When set, compare against this ref instead of the working tree alone. */
  baseRef?: string;
  /** When true, only staged changes. */
  staged?: boolean;
}

export interface GitCommitSubjectOptions {
  repositoryRoot: string;
  /** Inclusive range start; subjects are collected for `baseRef...HEAD`. */
  baseRef: string;
}

export interface GitClient {
  getChangedFiles(options: GitChangeOptions): Promise<ChangeSet>;
  /**
   * Read commit subjects for `baseRef...HEAD` (oldest first).
   * Empty when the range has no commits.
   */
  getCommitSubjects(options: GitCommitSubjectOptions): Promise<string[]>;
}
