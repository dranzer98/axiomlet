export type { GitChangeOptions, GitClient, GitCommitSubjectOptions } from "./types.js";
export { SystemGitClient, defaultGitClient, getRepositoryRoot, GitError } from "./client.js";
export { runGit, runGitBytes } from "./exec.js";
export type { RunGitOptions, RunGitBytesOptions, RunGitBytesResult } from "./exec.js";
export { parseNameStatusZ, parseNulPathsAsAdded, mergeChangedFiles } from "./parse-name-status.js";
export {
  createFileContentProvider,
  createWorkingTreeContentProvider,
  createRevisionContentProvider,
  assertSafeGitRevision,
  contentSourceForChangeSet,
  normalizeRepositoryRelativePath,
  readSnapshotTextOrThrow,
  readSnapshotBytes,
  listSnapshotFiles,
  listSnapshotFilesMatchingGlobs,
} from "./content.js";
export { materializeSnapshotToTemp } from "./materialize-snapshot.js";
export type {
  FileContentProvider,
  FileContentSource,
  FileContentReadResult,
  FileContentBytesResult,
  FileContentFailureReason,
  CreateFileContentProviderOptions,
} from "./content.js";
