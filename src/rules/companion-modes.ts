/**
 * Shared companion-file requirement modes for patch-completeness rules.
 *
 * Modes check presence and/or patch inclusion. They do not validate file contents.
 */

import path from "node:path";
import type { ChangeSet, ChangedFile } from "../core/types.js";
import type { FileContentProvider } from "../git/content.js";
import { createWorkingTreeContentProvider } from "../git/content.js";
import { isActiveChange } from "../shared/change-set.js";

export const COMPANION_MODES = ["exists", "changed", "exists-and-changed"] as const;
export type CompanionMode = (typeof COMPANION_MODES)[number];

export function isCompanionMode(value: unknown): value is CompanionMode {
  return typeof value === "string" && (COMPANION_MODES as readonly string[]).includes(value);
}

export function parseCompanionMode(
  value: unknown,
  ruleId: string,
  field: string,
  defaultMode: CompanionMode,
): CompanionMode {
  if (value === undefined) {
    return defaultMode;
  }
  if (!isCompanionMode(value)) {
    throw new Error(`Rule "${ruleId}" ${field} must be one of: ${COMPANION_MODES.join(", ")}.`);
  }
  return value;
}

/** Paths that count as "in the patch" for companion requirements. */
export function activeChangePathSet(changeSet: ChangeSet): Set<string> {
  const paths = new Set<string>();
  for (const file of changeSet.files) {
    if (isActiveChange(file.kind)) {
      paths.add(file.path.replaceAll("\\", "/"));
    }
  }
  return paths;
}

export function changeByPathMap(changeSet: ChangeSet): Map<string, ChangedFile> {
  return new Map(changeSet.files.map((file) => [file.path.replaceAll("\\", "/"), file] as const));
}

export type CompanionCheckFailure = "missing-exists" | "missing-changed";

export interface CompanionCheckResult {
  ok: boolean;
  failure?: CompanionCheckFailure;
}

/**
 * Evaluate a single companion path against the selected mode.
 * `exists` uses the snapshot content provider when available.
 */
export async function evaluateCompanionRequirement(options: {
  mode: CompanionMode;
  expectedPath: string;
  repositoryRoot: string;
  activeInChangeSet: ReadonlySet<string>;
  content?: FileContentProvider;
}): Promise<CompanionCheckResult> {
  const expected = options.expectedPath.replaceAll("\\", "/");
  const content = options.content ?? createWorkingTreeContentProvider(options.repositoryRoot);
  void path.resolve(options.repositoryRoot, expected);

  const needsExists = options.mode === "exists" || options.mode === "exists-and-changed";
  const needsChanged = options.mode === "changed" || options.mode === "exists-and-changed";

  if (needsExists) {
    let exists: boolean;
    try {
      exists = await content.exists(expected);
    } catch {
      exists = false;
    }
    if (!exists) {
      return { ok: false, failure: "missing-exists" };
    }
  }

  if (needsChanged && !options.activeInChangeSet.has(expected)) {
    return { ok: false, failure: "missing-changed" };
  }

  return { ok: true };
}

/**
 * Legacy required-migrations default: always require exists; require changed only
 * when the triggering path was added or renamed.
 */
export async function evaluateLegacyMigrationCompanion(options: {
  triggerKind: ChangedFile["kind"];
  expectedPath: string;
  repositoryRoot: string;
  activeInChangeSet: ReadonlySet<string>;
  content?: FileContentProvider;
}): Promise<CompanionCheckResult> {
  const existsResult = await evaluateCompanionRequirement({
    mode: "exists",
    expectedPath: options.expectedPath,
    repositoryRoot: options.repositoryRoot,
    activeInChangeSet: options.activeInChangeSet,
    ...(options.content !== undefined ? { content: options.content } : {}),
  });
  if (!existsResult.ok) {
    return existsResult;
  }
  if (
    (options.triggerKind === "added" || options.triggerKind === "renamed") &&
    !options.activeInChangeSet.has(options.expectedPath.replaceAll("\\", "/"))
  ) {
    return { ok: false, failure: "missing-changed" };
  }
  return { ok: true };
}
