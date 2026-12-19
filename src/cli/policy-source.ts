import path from "node:path";
import type { ChangeSet } from "../core/types.js";
import { createRevisionContentProvider, type FileContentProvider } from "../git/content.js";
import { GitError, runGit } from "../git/exec.js";
import { assertSafeGitRevision } from "../git/content.js";

export interface PolicySourcePlan {
  /**
   * Snapshot used to discover and read nested `.axiomlet.yml` files.
   * Also used for the root config when `configPath` is unset.
   */
  content: FileContentProvider;
  /** Absolute explicit `--config` path, when the operator pinned a trusted file. */
  configPath?: string;
  /** Operator-facing label: revision, path, `index`, or `working tree`. */
  label: string;
  /**
   * True when policy is not the analysis snapshot. `--base` checks always
   * qualify because analysis reads HEAD and policy reads the trusted revision.
   */
  distinctFromAnalysis: boolean;
}

async function verifyGitRevision(repositoryRoot: string, ref: string): Promise<void> {
  assertSafeGitRevision(ref);
  try {
    await runGit({ cwd: repositoryRoot, args: ["rev-parse", "--verify", `${ref}^{commit}`] });
  } catch (error) {
    if (error instanceof GitError) {
      throw new GitError(
        `Unknown or invalid Git policy revision "${ref}".`,
        error.exitCode,
        error.stderr,
      );
    }
    throw error;
  }
}

/**
 * Choose where `.axiomlet.yml` is loaded from.
 *
 * - default / `--staged`: same snapshot as analysis (working tree or index)
 * - `--base`: the `--base` ref, unless `--policy-ref` overrides it
 * - `--config`: working-tree checks read the named file from disk; `--staged`
 *   and `--base` load an in-repo `--config` file from the same policy snapshot
 */
export async function resolvePolicySource(options: {
  repositoryRoot: string;
  cwd: string;
  changeSet: ChangeSet;
  analysisContent: FileContentProvider;
  policyRef: string | undefined;
  configPath: string | undefined;
}): Promise<PolicySourcePlan> {
  const { repositoryRoot, cwd, changeSet, analysisContent, policyRef, configPath } = options;

  let revision: string | undefined;
  if (policyRef !== undefined) {
    revision = policyRef;
  } else if (changeSet.baseRef !== undefined) {
    revision = changeSet.baseRef;
  }

  if (revision !== undefined) {
    await verifyGitRevision(repositoryRoot, revision);
  }

  const content =
    revision !== undefined
      ? createRevisionContentProvider(repositoryRoot, revision)
      : analysisContent;

  const explicitConfig = configPath !== undefined ? path.resolve(cwd, configPath) : undefined;
  const trustedSnapshot = changeSet.staged === true || changeSet.baseRef !== undefined;
  const explicitRelative =
    explicitConfig !== undefined
      ? path.relative(path.resolve(repositoryRoot), explicitConfig).replaceAll("\\", "/")
      : undefined;
  const explicitInRepo =
    explicitRelative !== undefined &&
    explicitRelative.length > 0 &&
    explicitRelative !== "." &&
    !explicitRelative.startsWith("..") &&
    !path.isAbsolute(explicitRelative);

  let label: string;
  if (explicitConfig !== undefined && trustedSnapshot && explicitInRepo) {
    const snapshotName = revision ?? (content.source === "index" ? "index" : content.source);
    label = `${explicitRelative} from ${snapshotName}`;
  } else if (explicitConfig !== undefined && revision !== undefined) {
    label = `${explicitConfig} (nested from ${revision})`;
  } else if (explicitConfig !== undefined) {
    label = explicitConfig;
  } else if (revision !== undefined) {
    label = revision;
  } else if (analysisContent.source === "index") {
    label = "index";
  } else {
    label = "working tree";
  }

  return {
    content,
    ...(explicitConfig !== undefined ? { configPath: explicitConfig } : {}),
    label,
    distinctFromAnalysis: revision !== undefined || explicitConfig !== undefined,
  };
}
