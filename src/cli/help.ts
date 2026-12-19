import { PACKAGE_NAME, PACKAGE_VERSION } from "./package-meta.js";

export function formatHelp(): string {
  return `${PACKAGE_NAME} ${PACKAGE_VERSION}

Deterministic, local-first engineering policy checker.

Usage:
  axiomlet <command> [options]

Commands:
  init                 Scaffold a starter .axiomlet.yml
  check                Evaluate configured policy rules against Git changes
  architecture         Report import graph / cycles for the change set
  baseline update      Write a baseline of current findings
  rules                List builtin policy rules
  help                 Show this help message
  version              Show version

Options:
  --staged             Check staged changes only (check / architecture / baseline update)
  --base <ref>         Compare against a Git ref (check / architecture / baseline update)
  --policy-ref <ref>   Load .axiomlet.yml from this Git revision
                       (default for --base: the --base ref)
  --config <path>      Load the root policy file from this path
                       (disk on working-tree checks; snapshot on --staged / --base)
  --format <human|json|sarif|annotations|markdown>
                       Output format for check (default: human); architecture supports human|json
  --severity <level>    Minimum severity to report: error|warning|info
                       (default: info - report all)
  --baseline [path]    Exclude findings listed in a baseline file
  --no-baseline        Ignore configured / CLI baseline
  --update-baseline [path]
                       Rewrite the baseline from current findings (check)
  --output <path>      Baseline output path (baseline update)
  --profile <name>     Enable a named config profile (repeatable; comma-separated ok)
  --allow-package-extensions
                       On --staged / --base checks, allow package-name packs and
                       plugins from local node_modules (opt-in; default fail closed)
  --force              Overwrite an existing .axiomlet.yml (init)
  -h, --help           Show help
  -V, --version        Show version

Exit codes:
  0  Success / no error-severity findings (after severity, suppression, and baseline filters)
  1  Error-severity policy violations found
  2  Configuration, usage, or execution error

Examples:
  axiomlet init
  axiomlet check
  axiomlet check --staged --format json
  axiomlet check --format sarif
  axiomlet check --format annotations
  axiomlet check --format markdown
  axiomlet architecture
  axiomlet architecture --format json --base main
  axiomlet check --baseline
  axiomlet check --update-baseline
  axiomlet baseline update --output .axiomlet-baseline.json
  axiomlet check --base main --severity warning
  axiomlet check --base origin/main --policy-ref HEAD
  axiomlet check --base origin/main --config /trusted/.axiomlet.yml
`;
}

export function formatVersion(): string {
  return `${PACKAGE_NAME} ${PACKAGE_VERSION}`;
}
