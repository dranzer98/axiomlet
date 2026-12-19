import type { Severity } from "../core/types.js";
import type { ReportFormat } from "../reporters/types.js";

export type CliCommand =
  "init" | "check" | "architecture" | "rules" | "baseline" | "help" | "version";

export interface ParsedArgs {
  command: CliCommand | null;
  /** Raw positional args after the command. */
  positionals: string[];
  flags: {
    help: boolean;
    version: boolean;
    staged: boolean;
    base: string | undefined;
    /**
     * Explicit trusted Git revision for `.axiomlet.yml`.
     * When unset, `--base` checks load policy from the `--base` ref.
     */
    policyRef: string | undefined;
    /**
     * Explicit root config path from `--config` / `--config=<path>`.
     * `undefined` means the flag was not passed.
     */
    configPath: string | undefined;
    format: ReportFormat | undefined;
    severity: Severity | undefined;
    force: boolean;
    /**
     * Explicit baseline path from `--baseline` / `--baseline=<path>`.
     * Empty string means "use default / config path".
     * `undefined` means the flag was not passed.
     */
    baselinePath: string | undefined;
    /** When true, ignore config and CLI baseline paths. */
    noBaseline: boolean;
    /**
     * Path for `--update-baseline` / `--update-baseline=<path>`.
     * Empty string means default / config path. `undefined` means not passed.
     */
    updateBaselinePath: string | undefined;
    /** Optional output path for `baseline update --output`. */
    output: string | undefined;
    /**
     * When true, snapshot checks may load package-name packs and plugins from
     * local node_modules. Default is fail closed on --staged / --base.
     */
    allowPackageExtensions: boolean;
    /**
     * Named config profiles from repeated `--profile` / `--profile=a,b`.
     * Empty when unset.
     */
    profiles: string[];
  };
  /** Unknown flags that should produce a usage error. */
  unknownFlags: string[];
}

function takeValue(
  argv: string[],
  index: number,
  flagName: string,
  unknownFlags: string[],
): { value: string | undefined; nextIndex: number } {
  const inline = argv[index];
  if (inline !== undefined && inline.startsWith(`${flagName}=`)) {
    const value = inline.slice(`${flagName}=`.length);
    if (value.length === 0) {
      unknownFlags.push(`${flagName} (missing value)`);
      return { value: undefined, nextIndex: index };
    }
    return { value, nextIndex: index };
  }

  const value = argv[index + 1];
  if (value === undefined || value.startsWith("-")) {
    unknownFlags.push(`${flagName} (missing value)`);
    return { value: undefined, nextIndex: index };
  }
  return { value, nextIndex: index + 1 };
}

/**
 * Optional path flag: bare `--flag` means default path (empty string);
 * `--flag path` / `--flag=path` set an explicit path.
 */
function takeOptionalPath(
  argv: string[],
  index: number,
  flagName: string,
): { value: string; nextIndex: number } {
  const inline = argv[index];
  if (inline !== undefined && inline.startsWith(`${flagName}=`)) {
    const value = inline.slice(`${flagName}=`.length);
    return { value, nextIndex: index };
  }
  const value = argv[index + 1];
  if (value === undefined || value.startsWith("-")) {
    return { value: "", nextIndex: index };
  }
  return { value, nextIndex: index + 1 };
}

/**
 * Minimal argv parser. Intentionally hand-rolled to keep dependencies empty.
 */
export function parseArgs(argv: string[]): ParsedArgs {
  const flags = {
    help: false,
    version: false,
    staged: false,
    base: undefined as string | undefined,
    policyRef: undefined as string | undefined,
    configPath: undefined as string | undefined,
    format: undefined as ReportFormat | undefined,
    severity: undefined as Severity | undefined,
    force: false,
    baselinePath: undefined as string | undefined,
    noBaseline: false,
    updateBaselinePath: undefined as string | undefined,
    output: undefined as string | undefined,
    allowPackageExtensions: false,
    profiles: [] as string[],
  };
  const unknownFlags: string[] = [];
  const positionals: string[] = [];
  let command: CliCommand | null = null;

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === undefined) {
      continue;
    }

    if (arg === "--help" || arg === "-h") {
      flags.help = true;
      continue;
    }
    if (arg === "--version" || arg === "-V") {
      flags.version = true;
      continue;
    }
    if (arg === "--staged") {
      flags.staged = true;
      continue;
    }
    if (arg === "--force") {
      flags.force = true;
      continue;
    }
    if (arg === "--no-baseline") {
      flags.noBaseline = true;
      continue;
    }
    if (arg === "--allow-package-extensions") {
      flags.allowPackageExtensions = true;
      continue;
    }
    if (arg === "--base" || arg.startsWith("--base=")) {
      const { value, nextIndex } = takeValue(argv, i, "--base", unknownFlags);
      if (value !== undefined) {
        flags.base = value;
      }
      i = nextIndex;
      continue;
    }
    if (arg === "--policy-ref" || arg.startsWith("--policy-ref=")) {
      const { value, nextIndex } = takeValue(argv, i, "--policy-ref", unknownFlags);
      if (value !== undefined) {
        flags.policyRef = value;
      }
      i = nextIndex;
      continue;
    }
    if (arg === "--config" || arg.startsWith("--config=")) {
      const { value, nextIndex } = takeValue(argv, i, "--config", unknownFlags);
      if (value !== undefined) {
        flags.configPath = value;
      }
      i = nextIndex;
      continue;
    }
    if (arg === "--format" || arg.startsWith("--format=")) {
      const { value, nextIndex } = takeValue(argv, i, "--format", unknownFlags);
      if (value !== undefined) {
        if (
          value === "human" ||
          value === "json" ||
          value === "sarif" ||
          value === "annotations" ||
          value === "markdown"
        ) {
          flags.format = value;
        } else {
          unknownFlags.push(
            `--format (invalid value "${value}"; expected human|json|sarif|annotations|markdown)`,
          );
        }
      }
      i = nextIndex;
      continue;
    }
    if (arg === "--severity" || arg.startsWith("--severity=")) {
      const { value, nextIndex } = takeValue(argv, i, "--severity", unknownFlags);
      if (value !== undefined) {
        if (value === "error" || value === "warning" || value === "info") {
          flags.severity = value;
        } else {
          unknownFlags.push(`--severity (invalid value "${value}"; expected error|warning|info)`);
        }
      }
      i = nextIndex;
      continue;
    }
    if (arg === "--baseline" || arg.startsWith("--baseline=")) {
      const { value, nextIndex } = takeOptionalPath(argv, i, "--baseline");
      flags.baselinePath = value;
      i = nextIndex;
      continue;
    }
    if (arg === "--update-baseline" || arg.startsWith("--update-baseline=")) {
      const { value, nextIndex } = takeOptionalPath(argv, i, "--update-baseline");
      flags.updateBaselinePath = value;
      i = nextIndex;
      continue;
    }
    if (arg === "--output" || arg.startsWith("--output=")) {
      const { value, nextIndex } = takeValue(argv, i, "--output", unknownFlags);
      if (value !== undefined) {
        flags.output = value;
      }
      i = nextIndex;
      continue;
    }
    if (arg === "--profile" || arg.startsWith("--profile=")) {
      const { value, nextIndex } = takeValue(argv, i, "--profile", unknownFlags);
      if (value !== undefined) {
        for (const part of value.split(",")) {
          const trimmed = part.trim();
          if (trimmed.length > 0) {
            flags.profiles.push(trimmed);
          }
        }
      }
      i = nextIndex;
      continue;
    }
    if (arg.startsWith("-")) {
      unknownFlags.push(arg);
      continue;
    }

    if (command === null) {
      if (
        arg === "init" ||
        arg === "check" ||
        arg === "architecture" ||
        arg === "rules" ||
        arg === "baseline" ||
        arg === "help" ||
        arg === "version"
      ) {
        command = arg;
      } else {
        positionals.push(arg);
      }
    } else {
      positionals.push(arg);
    }
  }

  return { command, positionals, flags, unknownFlags };
}
