import { access, writeFile } from "node:fs/promises";
import path from "node:path";
import {
  ConfigError,
  DEFAULT_CONFIG_FILENAME,
  loadConfig,
  type AxiomletConfig,
} from "../config/index.js";
import { explicitTsconfigFromLanguages, PathResolver } from "../analyzers/shared/tsconfig-paths.js";
import {
  analyzeWithImportClosure,
  defaultPolicyEngine,
  filterChangeSet,
  hasErrorFindings,
  type ChangeSet,
  type Finding,
  type Rule,
  type Severity,
} from "../core/index.js";
import { defaultGitClient, getRepositoryRoot, GitError } from "../git/index.js";
import type { GitChangeOptions } from "../git/types.js";
import { filterFindingsByMinSeverity, getReporter, type ReportFormat } from "../reporters/index.js";
import { getBuiltinRule, listBuiltinRules } from "../rules/index.js";
import { EXIT_ERROR, EXIT_SUCCESS, EXIT_VIOLATIONS } from "./exit-codes.js";
import { formatHelp, formatVersion } from "./help.js";
import { PACKAGE_VERSION } from "./package-meta.js";
import type { ParsedArgs } from "./parse-args.js";
import { STARTER_AXIOMLET_YML } from "./scaffold.js";

export interface CommandResult {
  exitCode: number;
  stdout: string;
  stderr: string;
}

async function pathExists(filePath: string): Promise<boolean> {
  try {
    await access(filePath);
    return true;
  } catch {
    return false;
  }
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

function seedAnalyzablePaths(changeSet: ChangeSet): string[] {
  const paths: string[] = [];
  for (const file of changeSet.files) {
    if (file.kind === "deleted") {
      continue;
    }
    paths.push(file.path);
  }
  return paths.sort((a, b) => a.localeCompare(b));
}

function resolveEnabledRules(config: AxiomletConfig): Array<{
  rule: Rule;
  options: unknown;
  severity: Severity;
}> {
  const enabled: Array<{ rule: Rule; options: unknown; severity: Severity }> = [];
  const ruleIds = Object.keys(config.rules).sort((a, b) => a.localeCompare(b));

  for (const ruleId of ruleIds) {
    const rule = getBuiltinRule(ruleId);
    if (rule === undefined) {
      throw new ConfigError(
        `Unknown rule "${ruleId}". Run \`axiomlet rules\` to list builtin rules.`,
      );
    }
    const ruleConfig = config.rules[ruleId];
    if (ruleConfig === undefined) {
      continue;
    }
    let options: unknown;
    try {
      options = rule.validateOptions(ruleConfig.options ?? {});
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      throw new ConfigError(message);
    }
    enabled.push({
      rule,
      options,
      severity: ruleConfig.severity ?? rule.defaultSeverity,
    });
  }

  return enabled;
}

export interface CommandOptions {
  /** Working directory for config/Git discovery (defaults to process.cwd()). */
  cwd?: string;
}

/**
 * Scaffold a starter `.axiomlet.yml` at the repository root (or cwd).
 */
export async function runInit(
  args: ParsedArgs,
  options: CommandOptions = {},
): Promise<CommandResult> {
  const cwd = path.resolve(options.cwd ?? process.cwd());

  let targetDir = cwd;
  try {
    targetDir = await getRepositoryRoot(cwd);
  } catch {
    // Outside a Git repo: write relative to cwd.
  }

  const configPath = path.join(targetDir, DEFAULT_CONFIG_FILENAME);
  const relativePath = path.relative(cwd, configPath) || DEFAULT_CONFIG_FILENAME;

  if ((await pathExists(configPath)) && !args.flags.force) {
    return {
      exitCode: EXIT_ERROR,
      stdout: "",
      stderr: `${DEFAULT_CONFIG_FILENAME} already exists at ${relativePath}. Re-run with --force to overwrite.\n`,
    };
  }

  try {
    await writeFile(configPath, STARTER_AXIOMLET_YML, "utf8");
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return {
      exitCode: EXIT_ERROR,
      stdout: "",
      stderr: `Failed to write ${DEFAULT_CONFIG_FILENAME}: ${message}\n`,
    };
  }

  return {
    exitCode: EXIT_SUCCESS,
    stdout: `Created ${relativePath}\nEdit the file to match your repository layers and policies, then run \`axiomlet check\`.\n`,
    stderr: "",
  };
}

/**
 * Load config, resolve the Git change set, analyze sources, and evaluate policy rules.
 */
export async function runCheck(
  args: ParsedArgs,
  options: CommandOptions = {},
): Promise<CommandResult> {
  if (args.flags.staged && args.flags.base !== undefined) {
    return {
      exitCode: EXIT_ERROR,
      stdout: "",
      stderr:
        "Options --staged and --base cannot be used together.\nUse one change-selection mode per run.\n",
    };
  }

  const format: ReportFormat = args.flags.format ?? "human";
  const minSeverity: Severity = args.flags.severity ?? "info";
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
  let config: AxiomletConfig;
  try {
    const loaded = await loadConfig({ cwd, rootDir: repositoryRoot });
    configPath = loaded.configPath;
    config = loaded.config;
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

  let enabledRules: Array<{ rule: Rule; options: unknown; severity: Severity }>;
  try {
    enabledRules = resolveEnabledRules(config);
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
      stderr: `Failed to prepare rules: ${message}\n`,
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

  changeSet = filterChangeSet(changeSet, config.include, config.exclude);

  let analysis;
  try {
    const explicitTsconfig = explicitTsconfigFromLanguages(config.languages);
    const pathResolver = new PathResolver({
      repositoryRoot,
      ...(explicitTsconfig !== undefined ? { explicitTsconfig } : {}),
    });
    analysis = await analyzeWithImportClosure({
      repositoryRoot,
      seedPaths: seedAnalyzablePaths(changeSet),
      pathResolver,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return {
      exitCode: EXIT_ERROR,
      stdout: "",
      stderr: `Language analysis failed: ${message}\n`,
    };
  }

  let findings: Finding[];
  try {
    const result = await defaultPolicyEngine.check({
      repositoryRoot,
      changeSet,
      rules: enabledRules,
      analysis,
    });
    findings = result.findings;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return {
      exitCode: EXIT_ERROR,
      stdout: "",
      stderr: `Policy evaluation failed: ${message}\n`,
    };
  }

  findings = filterFindingsByMinSeverity(findings, minSeverity);

  const relativeConfig = path.relative(repositoryRoot, configPath) || configPath;
  const reporter = getReporter(format);
  const preamble =
    format === "human"
      ? [
          `Loaded config: ${relativeConfig} (${enabledRules.length} rule${enabledRules.length === 1 ? "" : "s"} enabled)`,
          formatChangeSummary(changeSet),
          `Language analysis: ${analysis.files.length} file(s) analyzed`,
        ]
      : undefined;
  const toolVersion = format === "sarif" ? PACKAGE_VERSION : undefined;

  const stdout = reporter.format({
    findings,
    ...(preamble !== undefined || toolVersion !== undefined
      ? {
          meta: {
            ...(preamble !== undefined ? { preamble } : {}),
            ...(toolVersion !== undefined ? { toolVersion } : {}),
          },
        }
      : {}),
  });

  return {
    exitCode: hasErrorFindings(findings) ? EXIT_VIOLATIONS : EXIT_SUCCESS,
    stdout,
    stderr: "",
  };
}

export function runRules(_args: ParsedArgs): CommandResult {
  const rules = listBuiltinRules();
  const lines = [
    `Builtin rules (${rules.length}):`,
    ...rules.map((rule) => `  ${rule.id} [${rule.defaultSeverity}] - ${rule.description}`),
    "",
  ];
  return {
    exitCode: EXIT_SUCCESS,
    stdout: lines.join("\n"),
    stderr: "",
  };
}

export function runHelp(): CommandResult {
  return { exitCode: EXIT_SUCCESS, stdout: formatHelp(), stderr: "" };
}

export function runVersion(): CommandResult {
  return { exitCode: EXIT_SUCCESS, stdout: `${formatVersion()}\n`, stderr: "" };
}
