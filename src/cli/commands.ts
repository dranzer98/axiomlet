import path from "node:path";
import { analyzePaths, defaultAnalyzerRegistry, type AnalysisResult } from "../analyzers/index.js";
import { ConfigError, loadConfig } from "../config/index.js";
import type { ChangeSet } from "../core/types.js";
import { defaultGitClient, getRepositoryRoot, GitError } from "../git/index.js";
import type { GitChangeOptions } from "../git/types.js";
import { EXIT_ERROR, EXIT_SUCCESS } from "./exit-codes.js";
import { formatHelp, formatVersion } from "./help.js";
import type { ParsedArgs } from "./parse-args.js";

export interface CommandResult {
  exitCode: number;
  stdout: string;
  stderr: string;
}

function notImplemented(feature: string): CommandResult {
  return {
    exitCode: EXIT_ERROR,
    stdout: "",
    stderr: `${feature} is not implemented yet. See CURSOR_PLAN.md for the milestone roadmap.\n`,
  };
}

function formatChangeSummary(changeSet: ChangeSet): string {
  const counts = {
    added: 0,
    modified: 0,
    deleted: 0,
    renamed: 0,
  };
  for (const file of changeSet.files) {
    counts[file.kind] += 1;
  }
  const mode =
    changeSet.staged === true
      ? "staged"
      : changeSet.baseRef !== undefined
        ? `base ${changeSet.baseRef}`
        : "working tree";
  return [
    `Changed files (${mode}): ${changeSet.files.length}`,
    `  added=${counts.added} modified=${counts.modified} deleted=${counts.deleted} renamed=${counts.renamed}`,
  ].join("\n");
}

function analyzablePaths(changeSet: ChangeSet): string[] {
  const paths: string[] = [];
  for (const file of changeSet.files) {
    if (file.kind === "deleted") {
      continue;
    }
    if (defaultAnalyzerRegistry.forFile(file.path) !== undefined) {
      paths.push(file.path);
    }
  }
  return paths.sort((a, b) => a.localeCompare(b));
}

function formatAnalysisSummary(analysis: AnalysisResult, candidateCount: number): string {
  let importCount = 0;
  let diagnosticCount = 0;
  for (const file of analysis.files) {
    importCount += file.imports.length;
    diagnosticCount += file.diagnostics?.length ?? 0;
  }
  return [
    `Language analysis: ${analysis.files.length} file(s) analyzed (${candidateCount} analyzable path(s))`,
    `  imports=${importCount} diagnostics=${diagnosticCount}`,
  ].join("\n");
}

export interface CommandOptions {
  /** Working directory for config/Git discovery (defaults to process.cwd()). */
  cwd?: string;
}

export function runInit(_args: ParsedArgs): CommandResult {
  return notImplemented("axiomlet init");
}

/**
 * Load config, resolve the Git change set, and run language analysis.
 * Policy rules arrive in Milestone 4 — this command must not invent findings.
 */
export async function runCheck(
  args: ParsedArgs,
  options: CommandOptions = {},
): Promise<CommandResult> {
  if (args.flags.staged && args.flags.base !== undefined) {
    return {
      exitCode: EXIT_ERROR,
      stdout: "",
      stderr: "Options --staged and --base cannot be used together.\n",
    };
  }

  const cwd = path.resolve(options.cwd ?? process.cwd());

  let repositoryRoot: string;
  try {
    repositoryRoot = await getRepositoryRoot(cwd);
  } catch (error) {
    const message =
      error instanceof GitError
        ? error.message
        : error instanceof Error
          ? error.message
          : String(error);
    return {
      exitCode: EXIT_ERROR,
      stdout: "",
      stderr: `${message}\nAxiomlet check must run inside a Git repository.\n`,
    };
  }

  let configPath: string;
  let ruleCount: number;
  try {
    const loaded = await loadConfig({ cwd, rootDir: repositoryRoot });
    configPath = loaded.configPath;
    ruleCount = Object.keys(loaded.config.rules).length;
  } catch (error) {
    if (error instanceof ConfigError) {
      return {
        exitCode: EXIT_ERROR,
        stdout: "",
        stderr: `${error.message}\n`,
      };
    }
    const message = error instanceof Error ? error.message : String(error);
    return {
      exitCode: EXIT_ERROR,
      stdout: "",
      stderr: `Failed to load configuration: ${message}\n`,
    };
  }

  let changeSet: ChangeSet;
  try {
    const gitOptions: GitChangeOptions = { repositoryRoot };
    if (args.flags.staged) {
      gitOptions.staged = true;
    }
    if (args.flags.base !== undefined) {
      gitOptions.baseRef = args.flags.base;
    }
    changeSet = await defaultGitClient.getChangedFiles(gitOptions);
  } catch (error) {
    const message =
      error instanceof GitError
        ? error.message
        : error instanceof Error
          ? error.message
          : String(error);
    return {
      exitCode: EXIT_ERROR,
      stdout: "",
      stderr: `${message}\n`,
    };
  }

  const candidatePaths = analyzablePaths(changeSet);
  let analysis: AnalysisResult;
  try {
    analysis = await analyzePaths(defaultAnalyzerRegistry, {
      repositoryRoot,
      filePaths: candidatePaths,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return {
      exitCode: EXIT_ERROR,
      stdout: "",
      stderr: `Language analysis failed: ${message}\n`,
    };
  }

  const relativeConfig = path.relative(repositoryRoot, configPath) || configPath;
  const stdout = [
    `Loaded config: ${relativeConfig} (${ruleCount} rule${ruleCount === 1 ? "" : "s"} configured)`,
    formatChangeSummary(changeSet),
    formatAnalysisSummary(analysis, candidatePaths.length),
    "",
    "Policy evaluation is not implemented yet (Milestone 4). Config, Git, and language analysis succeeded.",
    "",
  ].join("\n");

  return {
    exitCode: EXIT_ERROR,
    stdout,
    stderr: "",
  };
}

export function runRules(_args: ParsedArgs): CommandResult {
  return notImplemented("axiomlet rules");
}

export function runHelp(): CommandResult {
  return { exitCode: EXIT_SUCCESS, stdout: formatHelp(), stderr: "" };
}

export function runVersion(): CommandResult {
  return { exitCode: EXIT_SUCCESS, stdout: `${formatVersion()}\n`, stderr: "" };
}
