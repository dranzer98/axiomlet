export type { GitChangeOptions, GitClient } from "./types.js";
export { SystemGitClient, defaultGitClient, getRepositoryRoot, GitError } from "./client.js";
export { runGit } from "./exec.js";
export { parseNameStatusZ, parseNulPathsAsAdded, mergeChangedFiles } from "./parse-name-status.js";
