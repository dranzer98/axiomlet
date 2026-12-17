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

export function runInit(_args: ParsedArgs): CommandResult {
  return notImplemented("axiomlet init");
}

export function runCheck(args: ParsedArgs): CommandResult {
  if (args.flags.staged && args.flags.base !== undefined) {
    return {
      exitCode: EXIT_ERROR,
      stdout: "",
      stderr: "Options --staged and --base cannot be used together.\n",
    };
  }

  if (args.flags.staged) {
    return notImplemented("axiomlet check --staged");
  }
  if (args.flags.base !== undefined) {
    return notImplemented(`axiomlet check --base ${args.flags.base}`);
  }
  return notImplemented("axiomlet check");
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
