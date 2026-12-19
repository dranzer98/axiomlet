import { writeFile } from "node:fs/promises";
import path from "node:path";
import {
  DEFAULT_BASELINE_FILENAME,
  filterBaselineFindings,
  filterConfigSuppressions,
  filterInlineSuppressions,
  loadBaselineFile,
  writeFindingsBaseline,
  type BaselineDocument,
} from "../adoption/index.js";
import {
  ConfigError,
  DEFAULT_CONFIG_FILENAME,
  loadConfig,
  loadConfigFile,
  explicitConfigUsesSnapshot,
  partitionChangeSetByConfig,
  applySelectedProfiles,
  applyMatchingConditionals,
  type AxiomletConfig,
  type RootConfigOverride,
} from "../config/index.js";
import { compareFindings } from "../core/types.js";
import {
  createDefaultAnalyzerRegistry,
  explicitTsconfigFromLanguages,
  PathResolver,
  type AnalysisResult,
} from "../analyzers/index.js";
import {
  analyzeWithImportClosure,
  buildArchitectureReport,
  collectAnalyzerDiagnostics,
  defaultPolicyEngine,
  filterChangeSet,
  formatArchitectureReportHuman,
  hasErrorFindings,
  type ArchitectureGroupDefinition,
  type ChangeSet,
  type Finding,
  type Rule,
  type Severity,
} from "../core/index.js";
import {
  createFileContentProvider,
  defaultGitClient,
  getRepositoryRoot,
  GitError,
  type FileContentProvider,
} from "../git/index.js";
import type { GitChangeOptions } from "../git/types.js";
import { applyConfiguredPacks } from "../packs/index.js";
import { loadConfiguredPlugins, loadTrustedSnapshotPlugins } from "../plugins/index.js";
import { filterFindingsByMinSeverity, getReporter, type ReportFormat } from "../reporters/index.js";
import { getBuiltinRule, listBuiltinRules } from "../rules/index.js";
import { matchAnyGlob } from "../shared/glob.js";
import { pathVariantsForMatch } from "../shared/path-variants.js";
import { pathExists } from "../shared/repo-files.js";
import { EXIT_ERROR, EXIT_SUCCESS, EXIT_VIOLATIONS } from "./exit-codes.js";
import { formatHelp, formatVersion } from "./help.js";
import { PACKAGE_VERSION } from "./package-meta.js";
import type { ParsedArgs } from "./parse-args.js";
import { resolvePolicySource } from "./policy-source.js";
import { STARTER_AXIOMLET_YML } from "./scaffold.js";

export interface CommandResult {
  exitCode: number;
  stdout: string;
  stderr: string;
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

function resolveEnabledRules(
  config: AxiomletConfig,
  resolveRule: (ruleId: string) => Rule | undefined = getBuiltinRule,
): Array<{
  rule: Rule;
  options: unknown;
  severity: Severity;
}> {
  const enabled: Array<{ rule: Rule; options: unknown; severity: Severity }> = [];
  const ruleIds = Object.keys(config.rules).sort((a, b) => a.localeCompare(b));

  for (const ruleId of ruleIds) {
    const rule = resolveRule(ruleId);
    if (rule === undefined) {
      throw new ConfigError(
        `Unknown rule "${ruleId}". Run \`axiomlet rules\` to list builtin rules, or load it via plugins.`,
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

function createRuleResolver(extraRules: readonly Rule[]): (ruleId: string) => Rule | undefined {
  const byId = new Map<string, Rule>();
  for (const rule of listBuiltinRules()) {
    byId.set(rule.id, rule);
  }
  for (const rule of extraRules) {
    byId.set(rule.id, rule);
  }
  return (ruleId: string) => byId.get(ruleId);
}

function uniqueSorted(values: readonly string[]): string[] {
  return [...new Set(values.map((value) => value.trim()).filter((value) => value.length > 0))].sort(
    (a, b) => a.localeCompare(b),
  );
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

interface EvaluationSuccess {
  ok: true;
  repositoryRoot: string;
  configPath: string;
  /** Where root/nested policy was loaded from (revision, path, index, or working tree). */
  policySourceLabel: string;
  /** True when policy source is not the analysis snapshot. */
  policySourceDistinct: boolean;
  /** Root (repository) config before nested merges. */
  config: AxiomletConfig;
  enabledRules: Array<{ rule: Rule; options: unknown; severity: Severity }>;
  changeSet: ChangeSet;
  analysisFileCount: number;
  /** Full language analysis for the change-set import closure. */
  analysis: AnalysisResult;
  /** Findings after severity + per-package suppressions, before global baseline. */
  findings: Finding[];
  suppressedCount: number;
  nestedConfigCount: number;
  /** Number of plugin modules successfully loaded for this run. */
  pluginModuleCount: number;
  /** Number of policy packs successfully loaded for this run. */
  packCount: number;
  /** Policy snapshot used for config, packs, and snapshot baselines. */
  policyContent: FileContentProvider;
  /**
   * Effective configs keyed by nearest relative directory ("" = root),
   * used to resolve package-local baselines.
   */
  partitionBaselines: Array<{ key: string; config: AxiomletConfig; configDirectory: string }>;
}

type EvaluationResult = EvaluationSuccess | CommandResult;

function isCommandResult(value: EvaluationResult): value is CommandResult {
  return "exitCode" in value && !("ok" in value);
}

/**
 * Resolve a baseline file path relative to the repository root (or absolute).
 * Nested package `baseline:` values use the same repository-relative convention
 * as include/exclude globs.
 */
function resolveBaselinePath(
  repositoryRoot: string,
  config: AxiomletConfig,
  explicit: string | undefined,
): string {
  const relative =
    explicit !== undefined && explicit.length > 0
      ? explicit
      : config.baseline.length > 0
        ? config.baseline
        : DEFAULT_BASELINE_FILENAME;
  return path.isAbsolute(relative) ? relative : path.join(repositoryRoot, relative);
}

/**
 * Shared load → change set → analyze → evaluate pipeline.
 * Partitions changed files by nearest nested `.axiomlet.yml` and merges root→package.
 */
async function evaluateRepository(
  args: ParsedArgs,
  options: CommandOptions,
): Promise<EvaluationResult> {
  if (args.flags.staged && args.flags.base !== undefined) {
    return {
      exitCode: EXIT_ERROR,
      stdout: "",
      stderr:
        "Options --staged and --base cannot be used together.\nUse one change-selection mode per run.\n",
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

  // Analysis, companions, and stamps follow the change-set snapshot.
  // Policy for --base checks comes from a trusted revision (the --base ref by default).
  const content = createFileContentProvider({ repositoryRoot, changeSet });

  let policySource;
  try {
    policySource = await resolvePolicySource({
      repositoryRoot,
      cwd,
      changeSet,
      analysisContent: content,
      policyRef: args.flags.policyRef,
      configPath: args.flags.configPath,
    });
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

  let configPath: string;
  let config: AxiomletConfig;
  let rootOverride: RootConfigOverride | undefined;
  try {
    const loaded = await loadConfig({
      cwd,
      rootDir: repositoryRoot,
      ...(policySource.configPath !== undefined
        ? {
            configPath: policySource.configPath,
            content: policySource.content,
          }
        : { content: policySource.content }),
    });
    configPath = loaded.configPath;
    config = loaded.config;
    if (policySource.configPath !== undefined) {
      const fromSnapshot = explicitConfigUsesSnapshot(
        policySource.content,
        repositoryRoot,
        policySource.configPath,
      );
      const loadedFile = await loadConfigFile(
        policySource.configPath,
        fromSnapshot ? policySource.content : undefined,
      );
      rootOverride = {
        configPath: policySource.configPath,
        config: loadedFile.config,
        disabledRules: loadedFile.disabledRules,
      };
    }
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

  let partitions;
  try {
    partitions = await partitionChangeSetByConfig(
      repositoryRoot,
      changeSet,
      undefined,
      policySource.content,
      rootOverride,
    );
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
      stderr: `Failed to resolve nested configuration: ${message}\n`,
    };
  }

  let packCount: number;
  try {
    const packLoad = {
      baseDir: repositoryRoot,
      repositoryRoot,
      content: policySource.content,
      allowPackageExtensions: args.flags.allowPackageExtensions,
    };
    const rootPacks = await applyConfiguredPacks(config, packLoad);
    config = rootPacks.config;
    packCount = rootPacks.packCount;

    for (const partition of partitions) {
      const applied = await applyConfiguredPacks(partition.effective, packLoad);
      partition.effective = applied.config;
      if (applied.packCount > packCount) {
        packCount = applied.packCount;
      }
    }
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
      stderr: `Failed to load policy packs: ${message}\n`,
    };
  }

  try {
    const profileNames = args.flags.profiles;
    config = applySelectedProfiles(config, profileNames);
    config = applyMatchingConditionals(config, changeSet, process.env);
    for (const partition of partitions) {
      partition.effective = applySelectedProfiles(partition.effective, profileNames);
      partition.effective = applyMatchingConditionals(
        partition.effective,
        partition.changeSet,
        process.env,
      );
    }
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
      stderr: `Failed to apply profiles/conditionals: ${message}\n`,
    };
  }

  // Union plugin specs from every partition (and root) so analysis sees all analyzers.
  const pluginSpecifiers = uniqueSorted([
    ...config.plugins,
    ...partitions.flatMap((partition) => partition.effective.plugins),
  ]);

  let pluginRules: Rule[] = [];
  const analyzerRegistry = createDefaultAnalyzerRegistry({
    languages: config.languages,
  });
  let pluginModuleCount = 0;
  if (pluginSpecifiers.length > 0) {
    try {
      const reservedRuleIds = new Set(listBuiltinRules().map((rule) => rule.id));
      const reservedAnalyzerIds = new Set(analyzerRegistry.list().map((analyzer) => analyzer.id));
      const loaded =
        policySource.content.source === "working-tree"
          ? await loadConfiguredPlugins({
              specifiers: pluginSpecifiers,
              baseDir: repositoryRoot,
              repositoryRoot,
              reservedRuleIds,
              reservedAnalyzerIds,
            })
          : await loadTrustedSnapshotPlugins({
              specifiers: pluginSpecifiers,
              baseDir: repositoryRoot,
              repositoryRoot,
              content: policySource.content,
              allowPackageExtensions: args.flags.allowPackageExtensions,
              reservedRuleIds,
              reservedAnalyzerIds,
            });
      pluginRules = loaded.rules;
      pluginModuleCount = loaded.modulePaths.length;
      for (const analyzer of loaded.analyzers) {
        analyzerRegistry.register(analyzer);
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      return {
        exitCode: EXIT_ERROR,
        stdout: "",
        stderr: `Failed to load plugins: ${message}\n`,
      };
    }
  }

  const resolveRule = createRuleResolver(pluginRules);

  let rootEnabledRules: Array<{ rule: Rule; options: unknown; severity: Severity }>;
  try {
    rootEnabledRules = resolveEnabledRules(config, resolveRule);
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

  // Analyze the full change set before package include/exclude filters so
  // cross-package import closure stays available to every partition.
  let analysis;
  try {
    const explicitTsconfig = explicitTsconfigFromLanguages(config.languages);
    const pathResolver = await PathResolver.create({
      repositoryRoot,
      content,
      ...(explicitTsconfig !== undefined ? { explicitTsconfig } : {}),
    });
    analysis = await analyzeWithImportClosure({
      repositoryRoot,
      seedPaths: seedAnalyzablePaths(changeSet),
      pathResolver,
      registry: analyzerRegistry,
      content,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return {
      exitCode: EXIT_ERROR,
      stdout: "",
      stderr: `Language analysis failed: ${message}\n`,
    };
  }

  let commitSubjects: readonly string[] | undefined;
  const needsCommitSubjects =
    rootEnabledRules.some((entry) => entry.rule.id === "commit-message") ||
    partitions.some((partition) => "commit-message" in partition.effective.rules);
  if (needsCommitSubjects && changeSet.baseRef !== undefined) {
    try {
      commitSubjects = await defaultGitClient.getCommitSubjects({
        repositoryRoot,
        baseRef: changeSet.baseRef,
      });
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
  }

  const minSeverity: Severity = args.flags.severity ?? "info";
  const findings: Finding[] = [];
  let suppressedCount = 0;
  const partitionBaselines: EvaluationSuccess["partitionBaselines"] = [];
  let nestedConfigCount = 0;
  const filteredFiles: ChangeSet["files"] = [];

  for (const partition of partitions) {
    if (partition.key !== "") {
      nestedConfigCount += 1;
    }
    partitionBaselines.push({
      key: partition.key,
      config: partition.effective,
      configDirectory: partition.nearestDirectory,
    });

    let enabledRules: Array<{ rule: Rule; options: unknown; severity: Severity }>;
    try {
      enabledRules = resolveEnabledRules(partition.effective, resolveRule);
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

    const scopedChangeSet = filterChangeSet(
      partition.changeSet,
      partition.effective.include,
      partition.effective.exclude,
    );
    filteredFiles.push(...scopedChangeSet.files);

    let partitionFindings: Finding[];
    try {
      const result = await defaultPolicyEngine.check({
        repositoryRoot,
        changeSet: scopedChangeSet,
        rules: enabledRules,
        analysis,
        content,
        ...(commitSubjects !== undefined ? { commitSubjects } : {}),
      });
      partitionFindings = result.findings;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      return {
        exitCode: EXIT_ERROR,
        stdout: "",
        stderr: `Policy evaluation failed: ${message}\n`,
      };
    }

    partitionFindings = filterFindingsByMinSeverity(partitionFindings, minSeverity);
    const configFiltered = filterConfigSuppressions(
      partitionFindings,
      partition.effective.suppressions,
    );
    suppressedCount += configFiltered.suppressed.length;
    findings.push(...configFiltered.active);
  }

  findings.sort(compareFindings);
  filteredFiles.sort((a, b) => a.path.localeCompare(b.path));

  const inlineFiltered = await filterInlineSuppressions(findings, repositoryRoot, {
    content,
  });
  suppressedCount += inlineFiltered.suppressed.length;

  return {
    ok: true,
    repositoryRoot,
    configPath,
    policySourceLabel: policySource.label,
    policySourceDistinct: policySource.distinctFromAnalysis,
    config,
    enabledRules: rootEnabledRules,
    changeSet: {
      files: filteredFiles,
      ...(changeSet.baseRef !== undefined ? { baseRef: changeSet.baseRef } : {}),
      ...(changeSet.staged !== undefined ? { staged: changeSet.staged } : {}),
    },
    analysisFileCount: analysis.files.length,
    analysis,
    findings: inlineFiltered.active,
    suppressedCount,
    nestedConfigCount,
    pluginModuleCount,
    packCount,
    partitionBaselines,
    policyContent: policySource.content,
  };
}

async function applyAdoptionFilters(
  evaluation: EvaluationSuccess,
  args: ParsedArgs,
): Promise<
  | {
      findings: Finding[];
      suppressedCount: number;
      baselinedCount: number;
      baselinePathUsed: string | undefined;
      updateMessage: string | undefined;
    }
  | CommandResult
> {
  const { repositoryRoot, config } = evaluation;
  let active = [...evaluation.findings];
  const suppressedCount = evaluation.suppressedCount;

  let updateMessage: string | undefined;
  if (args.flags.updateBaselinePath !== undefined) {
    const baselineAbsolute = resolveBaselinePath(
      repositoryRoot,
      config,
      args.flags.updateBaselinePath,
    );
    try {
      await writeFindingsBaseline(baselineAbsolute, active);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      return {
        exitCode: EXIT_ERROR,
        stdout: "",
        stderr: `Failed to write baseline: ${message}\n`,
      };
    }
    const relative = path.relative(repositoryRoot, baselineAbsolute) || baselineAbsolute;
    updateMessage = `Updated baseline: ${relative} (${active.length} finding(s))`;
  }

  let baselinedCount = 0;
  let baselinePathUsed: string | undefined;

  const cliBaselineRequested =
    args.flags.noBaseline !== true &&
    (args.flags.baselinePath !== undefined || args.flags.updateBaselinePath !== undefined);

  // Global CLI baseline (or --update-baseline) applies to all findings.
  if (cliBaselineRequested) {
    const explicit =
      args.flags.baselinePath !== undefined
        ? args.flags.baselinePath
        : args.flags.updateBaselinePath !== undefined
          ? args.flags.updateBaselinePath
          : undefined;
    const baselineAbsolute = resolveBaselinePath(repositoryRoot, config, explicit);
    baselinePathUsed = path.relative(repositoryRoot, baselineAbsolute) || baselineAbsolute;

    let document: BaselineDocument | undefined;
    try {
      document = await loadBaselineFile(baselineAbsolute, {
        required: false,
        content: evaluation.policyContent,
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      return {
        exitCode: EXIT_ERROR,
        stdout: "",
        stderr: `Failed to load baseline: ${message}\n`,
      };
    }

    if (args.flags.updateBaselinePath !== undefined) {
      try {
        document = await loadBaselineFile(baselineAbsolute, { required: true });
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        return {
          exitCode: EXIT_ERROR,
          stdout: "",
          stderr: `Failed to reload baseline: ${message}\n`,
        };
      }
    }

    const filtered = filterBaselineFindings(active, document);
    baselinedCount += filtered.baselined.length;
    active = filtered.active;
  } else if (args.flags.noBaseline !== true) {
    // Package / root config baselines: filter findings per nearest config scope.
    const remaining: Finding[] = [];
    const usedPaths: string[] = [];
    const partitionKeys = evaluation.partitionBaselines.map((partition) => partition.key);

    for (const partition of evaluation.partitionBaselines) {
      const scoped = active.filter(
        (finding) => nearestPartitionKey(finding.filePath, partitionKeys) === partition.key,
      );
      if (partition.config.baseline.length === 0) {
        remaining.push(...scoped);
        continue;
      }

      const baselineAbsolute = resolveBaselinePath(repositoryRoot, partition.config, undefined);
      const relative = path.relative(repositoryRoot, baselineAbsolute) || baselineAbsolute;
      usedPaths.push(relative);

      let document: BaselineDocument | undefined;
      try {
        document = await loadBaselineFile(baselineAbsolute, {
          required: false,
          content: evaluation.policyContent,
        });
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        return {
          exitCode: EXIT_ERROR,
          stdout: "",
          stderr: `Failed to load baseline: ${message}\n`,
        };
      }

      const filtered = filterBaselineFindings(scoped, document);
      baselinedCount += filtered.baselined.length;
      remaining.push(...filtered.active);
    }

    active = remaining.sort(compareFindings);
    if (usedPaths.length > 0) {
      baselinePathUsed = [...new Set(usedPaths)].sort((a, b) => a.localeCompare(b)).join(", ");
    }
  }

  return {
    findings: active,
    suppressedCount,
    baselinedCount,
    baselinePathUsed,
    updateMessage,
  };
}

/**
 * Pick the deepest partition key that contains `filePath`.
 * Keys are repository-relative directories ("" = root).
 */
function nearestPartitionKey(filePath: string, keys: readonly string[]): string {
  const normalized = filePath.replaceAll("\\", "/");
  const deepestFirst = [...keys].sort((a, b) => b.length - a.length || a.localeCompare(b));
  for (const key of deepestFirst) {
    if (key === "") {
      continue;
    }
    if (normalized === key || normalized.startsWith(`${key}/`)) {
      return key;
    }
  }
  return "";
}

/**
 * Load config, resolve the Git change set, analyze sources, and evaluate policy rules.
 */
export async function runCheck(
  args: ParsedArgs,
  options: CommandOptions = {},
): Promise<CommandResult> {
  const evaluation = await evaluateRepository(args, options);
  if (isCommandResult(evaluation)) {
    return evaluation;
  }

  const adoption = await applyAdoptionFilters(evaluation, args);
  if ("exitCode" in adoption) {
    return adoption;
  }

  const findings = adoption.findings;
  const diagnostics = collectAnalyzerDiagnostics(evaluation.analysis);
  const format: ReportFormat = args.flags.format ?? "human";
  const relativeConfig =
    path.relative(evaluation.repositoryRoot, evaluation.configPath) || evaluation.configPath;
  const reporter = getReporter(format);
  const preamble =
    format === "human"
      ? [
          `Loaded config: ${relativeConfig} (${evaluation.enabledRules.length} rule${evaluation.enabledRules.length === 1 ? "" : "s"} enabled)`,
          ...(evaluation.policySourceDistinct
            ? [`Policy source: ${evaluation.policySourceLabel}`]
            : []),
          ...(evaluation.nestedConfigCount > 0
            ? [`Nested package configs: ${evaluation.nestedConfigCount}`]
            : []),
          ...(evaluation.pluginModuleCount > 0
            ? [`Plugins loaded: ${evaluation.pluginModuleCount}`]
            : []),
          ...(evaluation.packCount > 0 ? [`Packs loaded: ${evaluation.packCount}`] : []),
          formatChangeSummary(evaluation.changeSet),
          `Language analysis: ${evaluation.analysisFileCount} file(s) analyzed`,
          ...(adoption.suppressedCount > 0
            ? [`Suppressed: ${adoption.suppressedCount} finding(s)`]
            : []),
          ...(adoption.baselinedCount > 0
            ? [
                `Baselined: ${adoption.baselinedCount} finding(s)${adoption.baselinePathUsed !== undefined ? ` (${adoption.baselinePathUsed})` : ""}`,
              ]
            : []),
          ...(adoption.updateMessage !== undefined ? [adoption.updateMessage] : []),
        ]
      : undefined;
  const toolVersion = format === "sarif" ? PACKAGE_VERSION : undefined;

  const stdout = reporter.format({
    findings,
    ...(diagnostics.length > 0 ? { diagnostics } : {}),
    ...(preamble !== undefined || toolVersion !== undefined
      ? {
          meta: {
            ...(preamble !== undefined ? { preamble } : {}),
            ...(toolVersion !== undefined ? { toolVersion } : {}),
          },
        }
      : {}),
  });

  const hasErrorDiagnostics = diagnostics.some((diagnostic) => diagnostic.severity === "error");
  return {
    exitCode: hasErrorFindings(findings) || hasErrorDiagnostics ? EXIT_VIOLATIONS : EXIT_SUCCESS,
    stdout,
    stderr: "",
  };
}

function groupsFromConfig(config: AxiomletConfig): ArchitectureGroupDefinition[] {
  const groups: ArchitectureGroupDefinition[] = [];
  const architecture = config.rules["architecture-boundaries"];
  if (architecture?.options !== undefined && typeof architecture.options === "object") {
    const layers = (architecture.options as { layers?: unknown }).layers;
    if (Array.isArray(layers)) {
      for (const layer of layers) {
        if (
          typeof layer === "object" &&
          layer !== null &&
          typeof (layer as { name?: unknown }).name === "string" &&
          Array.isArray((layer as { paths?: unknown }).paths)
        ) {
          groups.push({
            kind: "layer",
            name: (layer as { name: string }).name,
            paths: [...(layer as { paths: string[] }).paths],
          });
        }
      }
    }
  }
  const packages = config.rules["package-boundaries"];
  if (packages?.options !== undefined && typeof packages.options === "object") {
    const entries = (packages.options as { packages?: unknown }).packages;
    if (Array.isArray(entries)) {
      for (const entry of entries) {
        if (
          typeof entry === "object" &&
          entry !== null &&
          typeof (entry as { name?: unknown }).name === "string" &&
          Array.isArray((entry as { paths?: unknown }).paths)
        ) {
          groups.push({
            kind: "package",
            name: (entry as { name: string }).name,
            paths: [...(entry as { paths: string[] }).paths],
          });
        }
      }
    }
  }
  return groups;
}

function matchGroupPaths(paths: readonly string[], filePath: string): boolean {
  const candidates = pathVariantsForMatch(filePath);
  return candidates.some((candidate) => matchAnyGlob(paths, candidate));
}

/**
 * Report the change-set import graph, cycles, groups, and analyzer diagnostics.
 */
export async function runArchitecture(
  args: ParsedArgs,
  options: CommandOptions = {},
): Promise<CommandResult> {
  const format = args.flags.format ?? "human";
  if (format === "sarif" || format === "annotations" || format === "markdown") {
    return {
      exitCode: EXIT_ERROR,
      stdout: "",
      stderr:
        `architecture does not support --format ${format}. Use human or json.\n\n` + formatHelp(),
    };
  }

  const evaluation = await evaluateRepository(args, options);
  if (isCommandResult(evaluation)) {
    return evaluation;
  }

  const report = buildArchitectureReport({
    analysis: evaluation.analysis,
    changeSet: evaluation.changeSet,
    groups: groupsFromConfig(evaluation.config),
    matchGroup: matchGroupPaths,
  });

  if (format === "json") {
    return {
      exitCode: EXIT_SUCCESS,
      stdout: `${JSON.stringify(report, null, 2)}\n`,
      stderr: "",
    };
  }

  return {
    exitCode: EXIT_SUCCESS,
    stdout: formatArchitectureReportHuman(report),
    stderr: "",
  };
}

/**
 * `axiomlet baseline update` - snapshot current findings into a baseline file.
 */
export async function runBaseline(
  args: ParsedArgs,
  options: CommandOptions = {},
): Promise<CommandResult> {
  const subcommand = args.positionals[0];
  if (subcommand !== "update") {
    return {
      exitCode: EXIT_ERROR,
      stdout: "",
      stderr: `Unknown baseline subcommand${subcommand !== undefined ? `: ${subcommand}` : ""}. Use \`axiomlet baseline update\`.\n\n${formatHelp()}`,
    };
  }

  // Treat as check --update-baseline with optional --output.
  const updatePath =
    args.flags.output ??
    (args.flags.updateBaselinePath !== undefined ? args.flags.updateBaselinePath : "");
  const synthetic: ParsedArgs = {
    ...args,
    flags: {
      ...args.flags,
      updateBaselinePath: updatePath,
      // Ensure the just-written baseline is applied so exit is clean for known findings.
      baselinePath: updatePath,
      noBaseline: false,
    },
  };

  const evaluation = await evaluateRepository(synthetic, options);
  if (isCommandResult(evaluation)) {
    return evaluation;
  }

  const adoption = await applyAdoptionFilters(evaluation, synthetic);
  if ("exitCode" in adoption) {
    return adoption;
  }

  const recorded = adoption.baselinedCount + adoption.findings.length;
  const display =
    adoption.updateMessage ??
    `Updated baseline: ${adoption.baselinePathUsed ?? DEFAULT_BASELINE_FILENAME} (${recorded} finding(s))`;

  return {
    exitCode: EXIT_SUCCESS,
    stdout: `${display}\n`,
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
