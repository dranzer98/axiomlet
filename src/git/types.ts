/**
 * Git integration contracts (implementation in Milestone 2).
 */

import type { ChangeSet } from "../core/types.js";

export interface GitChangeOptions {
  repositoryRoot: string;
  /** When set, compare against this ref instead of the working tree alone. */
  baseRef?: string;
  /** When true, only staged changes. */
  staged?: boolean;
}

export interface GitClient {
  getChangedFiles(options: GitChangeOptions): Promise<ChangeSet>;
}
