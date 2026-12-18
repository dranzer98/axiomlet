/**
 * Change-set path helpers shared by rules and config conditionals.
 */

/** True for added, modified, or renamed change kinds (active patch membership). */
export function isActiveChange(kind: string): boolean {
  return kind === "added" || kind === "modified" || kind === "renamed";
}
