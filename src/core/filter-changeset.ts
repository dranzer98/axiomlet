import { matchAnyGlob } from "../shared/glob.js";
import type { ChangeSet, ChangedFile } from "./types.js";

function pathMatchesFilters(
  filePath: string,
  include: readonly string[],
  exclude: readonly string[],
): boolean {
  if (include.length > 0 && !matchAnyGlob(include, filePath)) {
    return false;
  }
  if (exclude.length > 0 && matchAnyGlob(exclude, filePath)) {
    return false;
  }
  return true;
}

function changedFileMatches(
  file: ChangedFile,
  include: readonly string[],
  exclude: readonly string[],
): boolean {
  if (pathMatchesFilters(file.path, include, exclude)) {
    return true;
  }
  if (file.previousPath !== undefined) {
    return pathMatchesFilters(file.previousPath, include, exclude);
  }
  return false;
}

/**
 * Apply config include/exclude globs to a change set.
 * Empty include means "all paths"; exclude always removes matches.
 */
export function filterChangeSet(
  changeSet: ChangeSet,
  include: readonly string[],
  exclude: readonly string[],
): ChangeSet {
  if (include.length === 0 && exclude.length === 0) {
    return changeSet;
  }
  const files = changeSet.files.filter((file) => changedFileMatches(file, include, exclude));
  const filtered: ChangeSet = { files };
  if (changeSet.baseRef !== undefined) {
    filtered.baseRef = changeSet.baseRef;
  }
  if (changeSet.staged !== undefined) {
    filtered.staged = changeSet.staged;
  }
  return filtered;
}
