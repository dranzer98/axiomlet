import {
  runArchitecture,
  runBaseline,
  runCheck,
  runHelp,
  runInit,
  runRules,
  runVersion,
  type CommandOptions,
  type CommandResult,
} from "./commands.js";
import { EXIT_ERROR } from "./exit-codes.js";
import { formatHelp } from "./help.js";
import { parseArgs } from "./parse-args.js";

export async function runCli(argv: string[], options: CommandOptions = {}): Promise<CommandResult> {
  const args = parseArgs(argv);

  if (args.unknownFlags.length > 0) {
    return {
      exitCode: EXIT_ERROR,
      stdout: "",
      stderr: `Unknown option(s): ${args.unknownFlags.join(", ")}\n\n${formatHelp()}`,
    };
  }

  if (args.flags.version || args.command === "version") {
    return runVersion();
  }

  if (args.flags.help || args.command === "help") {
    return runHelp();
  }

  if (args.command === null) {
    if (args.positionals.length > 0) {
      return {
        exitCode: EXIT_ERROR,
        stdout: "",
        stderr: `Unknown command: ${args.positionals[0]}\n\n${formatHelp()}`,
      };
    }
    return runHelp();
  }

  switch (args.command) {
    case "init":
      return runInit(args, options);
    case "check":
      return runCheck(args, options);
    case "architecture":
      return runArchitecture(args, options);
    case "baseline":
      return runBaseline(args, options);
    case "rules":
      return runRules(args);
  }
}
