import { readFile } from "node:fs/promises";
import path from "node:path";
import type { Finding, Rule, RuleContext } from "../core/types.js";
import { matchAnyGlob } from "../shared/glob.js";
import { listFilesMatchingGlobs } from "../shared/repo-files.js";
import { assertPlainObject, assertStringArray } from "./helpers.js";

export interface EnvConsistencyOptions {
  /** Paths/globs for declared env key catalogs (`.env.example`, etc.). */
  declared: string[];
  /**
   * Globs for source files scanned for env usage when they appear in the change set.
   * Default covers common JS/TS/Python/Go/YAML workflow paths.
   */
  sources: string[];
  /** Env key names to skip. */
  ignore: string[];
}

const DEFAULT_SOURCES = [
  "src/**/*.{ts,tsx,js,jsx,mjs,cjs}",
  "scripts/**/*.{ts,tsx,js,jsx,mjs,cjs}",
  "**/.github/workflows/*.{yml,yaml}",
  "**/*.{py,go}",
];

function isActiveChange(kind: string): boolean {
  return kind === "added" || kind === "modified" || kind === "renamed";
}

/**
 * Expand a limited `{a,b}` brace segment used in default source globs.
 * Only supports a single brace group of comma-separated alternatives.
 */
export function expandBraceGlob(pattern: string): string[] {
  const match = /\{([^{}]+)\}/.exec(pattern);
  if (match === null || match.index === undefined) {
    return [pattern];
  }
  const before = pattern.slice(0, match.index);
  const after = pattern.slice(match.index + match[0].length);
  return match[1]!.split(",").map((part) => `${before}${part}${after}`);
}

function expandPatterns(patterns: readonly string[]): string[] {
  const out: string[] = [];
  for (const pattern of patterns) {
    out.push(...expandBraceGlob(pattern));
  }
  return out;
}

/**
 * Parse KEY names from dotenv-style files (KEY=value). Ignores blank lines and `#` comments.
 */
export function parseDeclaredEnvKeys(content: string): string[] {
  const keys = new Set<string>();
  for (const rawLine of content.replaceAll("\r\n", "\n").split("\n")) {
    const line = rawLine.trim();
    if (line.length === 0 || line.startsWith("#")) {
      continue;
    }
    const withoutExport = line.startsWith("export ") ? line.slice("export ".length).trim() : line;
    const match = /^([A-Za-z_][A-Za-z0-9_]*)\s*=/.exec(withoutExport);
    if (match !== null) {
      keys.add(match[1]!);
    }
  }
  return [...keys].sort((a, b) => a.localeCompare(b));
}

const PROCESS_ENV_DOT = /process\.env\.([A-Za-z_][A-Za-z0-9_]*)/g;
const PROCESS_ENV_INDEX = /process\.env\[\s*['"]([A-Za-z_][A-Za-z0-9_]*)['"]\s*\]/g;
const IMPORT_META_ENV = /import\.meta\.env\.([A-Za-z_][A-Za-z0-9_]*)/g;
const OS_ENVIRON = /os\.environ\[\s*['"]([A-Za-z_][A-Za-z0-9_]*)['"]\s*\]/g;
const OS_GETENV = /os\.getenv\(\s*['"]([A-Za-z_][A-Za-z0-9_]*)['"]/g;
const GO_OS_GETENV = /os\.Getenv\(\s*["']([A-Za-z_][A-Za-z0-9_]*)["']/g;
const GITHUB_SECRETS = /\{\{\s*secrets\.([A-Za-z_][A-Za-z0-9_]*)\s*\}\}/g;
const GITHUB_ENV_CONTEXT = /\{\{\s*env\.([A-Za-z_][A-Za-z0-9_]*)\s*\}\}/g;

/**
 * Extract referenced environment variable names from source text.
 */
export function extractEnvKeysFromSource(content: string): string[] {
  const keys = new Set<string>();
  const patterns = [
    PROCESS_ENV_DOT,
    PROCESS_ENV_INDEX,
    IMPORT_META_ENV,
    OS_ENVIRON,
    OS_GETENV,
    GO_OS_GETENV,
    GITHUB_SECRETS,
    GITHUB_ENV_CONTEXT,
  ];
  for (const pattern of patterns) {
    pattern.lastIndex = 0;
    let match: RegExpExecArray | null;
    while ((match = pattern.exec(content)) !== null) {
      keys.add(match[1]!);
    }
  }
  return [...keys].sort((a, b) => a.localeCompare(b));
}

export const envConsistencyRule: Rule = {
  id: "env-consistency",
  description:
    "Require environment variable names used in changed sources to appear in declared env catalogs.",
  defaultSeverity: "error",

  validateOptions(options: unknown): EnvConsistencyOptions {
    const raw = assertPlainObject(options, this.id);
    for (const key of Object.keys(raw)) {
      if (key !== "declared" && key !== "sources" && key !== "ignore") {
        throw new Error(
          `Rule "${this.id}" has unknown option "${key}". Allowed options: declared, sources, ignore.`,
        );
      }
    }
    if (!("declared" in raw)) {
      throw new Error(
        `Rule "${this.id}" requires options.declared (array of .env.example-style paths or globs).`,
      );
    }
    assertStringArray(raw["declared"], this.id, "declared");
    if ((raw["declared"] as string[]).length === 0) {
      throw new Error(`Rule "${this.id}" options.declared must be a non-empty array.`);
    }

    let sources = [...DEFAULT_SOURCES];
    if ("sources" in raw) {
      assertStringArray(raw["sources"], this.id, "sources");
      if ((raw["sources"] as string[]).length === 0) {
        throw new Error(`Rule "${this.id}" options.sources must be a non-empty array when set.`);
      }
      sources = [...(raw["sources"] as string[])];
    }

    let ignore: string[] = [];
    if ("ignore" in raw) {
      assertStringArray(raw["ignore"], this.id, "ignore");
      ignore = [...(raw["ignore"] as string[])];
    }

    return {
      declared: [...(raw["declared"] as string[])],
      sources,
      ignore,
    };
  },

  async evaluate(context: RuleContext): Promise<Finding[]> {
    const options = context.options as EnvConsistencyOptions;
    const findings: Finding[] = [];
    const ignore = new Set(options.ignore);
    const sourceGlobs = expandPatterns(options.sources);

    const activePaths = context.changeSet.files
      .filter((file) => isActiveChange(file.kind))
      .map((file) => file.path.replaceAll("\\", "/"))
      .sort((a, b) => a.localeCompare(b));

    const changedSources = activePaths.filter((filePath) => matchAnyGlob(sourceGlobs, filePath));
    if (changedSources.length === 0) {
      return findings;
    }

    const declaredPaths = await listFilesMatchingGlobs(context.repositoryRoot, options.declared);
    if (declaredPaths.length === 0) {
      findings.push({
        ruleId: this.id,
        severity: context.severity,
        filePath: changedSources[0]!,
        message: `env-consistency has no on-disk declared catalogs matching ${options.declared.join(", ")}.`,
        suggestion: "Add a .env.example (or similar) or adjust options.declared.",
      });
      return findings;
    }

    const declaredKeys = new Set<string>();
    for (const declaredPath of declaredPaths) {
      try {
        const content = await readFile(path.resolve(context.repositoryRoot, declaredPath), "utf8");
        for (const key of parseDeclaredEnvKeys(content)) {
          declaredKeys.add(key);
        }
      } catch {
        findings.push({
          ruleId: this.id,
          severity: context.severity,
          filePath: declaredPath,
          message: `Could not read declared env catalog "${declaredPath}".`,
          suggestion: "Fix the file path or permissions.",
        });
      }
    }

    for (const sourcePath of changedSources) {
      let content: string;
      try {
        content = await readFile(path.resolve(context.repositoryRoot, sourcePath), "utf8");
      } catch {
        continue;
      }
      const used = extractEnvKeysFromSource(content).filter((key) => !ignore.has(key));
      for (const key of used) {
        if (!declaredKeys.has(key)) {
          findings.push({
            ruleId: this.id,
            severity: context.severity,
            filePath: sourcePath,
            message: `Environment variable "${key}" is used in "${sourcePath}" but is not declared in ${options.declared.join(", ")}.`,
            suggestion: `Add ${key} to a declared catalog, ignore it via options.ignore, or remove the usage.`,
          });
        }
      }
    }

    return findings;
  },
};
