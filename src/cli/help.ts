import { PACKAGE_NAME, PACKAGE_VERSION } from "./package-meta.js";

export function formatHelp(): string {
  return `${PACKAGE_NAME} ${PACKAGE_VERSION}

Deterministic, local-first engineering policy checker.

Usage:
  axiomlet <command> [options]

Commands:
  init                 Scaffold a starter .axiomlet.yml
  check                Evaluate configured policy rules against Git changes
  rules                List builtin policy rules
  help                 Show this help message
  version              Show version

Options:
  --staged             Check staged changes only (check)
  --base <ref>         Compare against a Git ref (check)
  --format <human|json|sarif>
                       Output format for check (default: human)
  --severity <level>    Minimum severity to report: error|warning|info
                       (default: info - report all)
  --force              Overwrite an existing .axiomlet.yml (init)
  -h, --help           Show help
  -V, --version        Show version

Exit codes:
  0  Success / no error-severity findings (after severity filter)
  1  Error-severity policy violations found
  2  Configuration, usage, or execution error

Examples:
  axiomlet init
  axiomlet check
  axiomlet check --staged --format json
  axiomlet check --format sarif
  axiomlet check --base main --severity warning
`;
}

export function formatVersion(): string {
  return `${PACKAGE_NAME} ${PACKAGE_VERSION}`;
}
