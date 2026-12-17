export type CliCommand = "init" | "check" | "rules" | "help" | "version";

export interface ParsedArgs {
  command: CliCommand | null;
  /** Raw positional args after the command. */
  positionals: string[];
  flags: {
    help: boolean;
    version: boolean;
    staged: boolean;
    base: string | undefined;
  };
  /** Unknown flags that should produce a usage error. */
  unknownFlags: string[];
}

/**
 * Minimal argv parser. Intentionally hand-rolled to keep Milestone 1 dependencies empty.
 */
export function parseArgs(argv: string[]): ParsedArgs {
  const flags = {
    help: false,
    version: false,
    staged: false,
    base: undefined as string | undefined,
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
    if (arg === "--base") {
      const value = argv[i + 1];
      if (value === undefined || value.startsWith("-")) {
        unknownFlags.push("--base (missing value)");
      } else {
        flags.base = value;
        i += 1;
      }
      continue;
    }
    if (arg.startsWith("--base=")) {
      const value = arg.slice("--base=".length);
      if (value.length === 0) {
        unknownFlags.push("--base (missing value)");
      } else {
        flags.base = value;
      }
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
        arg === "rules" ||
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
