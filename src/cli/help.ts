import { PACKAGE_NAME, PACKAGE_VERSION } from "./package-meta.js";

export function formatHelp(): string {
  return `${PACKAGE_NAME} ${PACKAGE_VERSION}

Deterministic, local-first engineering policy checker.

Usage:
  axiomlet <command> [options]

Commands:
  init                 Create a starter .axiomlet.yml (not implemented yet)
  check                Load config and detect Git changes (policy evaluation not implemented yet)
  rules                List available rules (not implemented yet)
  help                 Show this help message
  version              Show version

Options:
  --staged             Check staged changes only (requires check)
  --base <ref>         Compare against a Git ref (requires check)
  -h, --help           Show help
  -V, --version        Show version

Exit codes:
  0  Success / no violations
  1  Policy violations found
  2  Configuration or execution error
`;
}

export function formatVersion(): string {
  return `${PACKAGE_NAME} ${PACKAGE_VERSION}`;
}
