# Concepts

Axiomlet is a **deterministic engineering policy checker**. Teams write explicit rules in `.axiomlet.yml`; Axiomlet evaluates those rules against **Git changes** in the repository and reports structured findings.

## What Axiomlet is for

- Preventing architectural drift (layer boundaries, forbidden imports)
- Guarding protected paths (generated code, lockfiles you treat as sacred)
- Enforcing test-file expectations when sources change
- Restricting which paths may change under a given policy (`file-scope`)

It complements ESLint, Semgrep, SonarQube, and test runners. It does **not** replace them, and it does **not** rewrite your source.

## Core principles

| Principle | Meaning |
| --- | --- |
| Deterministic | Same repo state + same config → same findings |
| Local-first | Core engine needs no network |
| No LLM | MVP does not call models or external APIs |
| Language-agnostic core | Policy evaluation is separate from language parsers |
| Explainable | Every finding names the rule, location, and reason |
| Read-only | Never modifies source files |
| Incremental | Analyzes changed files (and import closure when needed) |

## How a check works

1. Discover the Git repository root and load the root `.axiomlet.yml` (plus any nested package configs).
2. Compute a **change set** (unstaged/working-tree vs `HEAD`, `--staged`, or `--base <ref>`). Diffs use Git rename (`-M`) and copy (`-C`) detection; copies appear as added at the destination.
3. Partition changed files by nearest config, merge root→package policies, and apply each effective `include` / `exclude`.
4. Load configured local plugins (custom rules and analyzers) from disk.
5. Run language analyzers on the change set (shared analysis graph, including plugin analyzers).
6. Evaluate enabled rules per package partition (builtin + plugin rules).
7. Filter by `--severity`, apply suppressions and optional baselines, format with the selected reporter (human / JSON / SARIF / annotations / markdown), and set the exit code.

## Findings

Each finding includes:

- Rule ID and severity (`error` | `warning` | `info`)
- File path, and line/column when available
- Human-readable message and optional remediation (`suggestion`); reporters always print a remediation (rule text or a stable default)
- Optional `dependencyPath` hop list when a rule explains how A reaches B (re-export chains, BFS transitive paths, and alternate-path counts in messages)

Stable finding identity (rule + path + location + message) powers suppressions and baselines. See [reporting.md](./reporting.md) and [adoption.md](./adoption.md).

`axiomlet architecture` prints the change-set import graph (edges, cycles, groups, diagnostics) without failing on policy violations.

Exit codes for `axiomlet check`:

- `0`: no **error**-severity findings remain after severity, suppression, and baseline filters (warnings alone do not fail); no error analyzer diagnostics
- `1`: one or more error-severity violations or error analyzer diagnostics
- `2`: configuration, usage, or execution error

## What Axiomlet is not

- Not an AI code reviewer
- Not a hosted dashboard or SaaS product
- Not a formatter or auto-fixer
- Not a substitute for your unit/integration test suite
- Not a multi-language linter beyond the shipped analyzers (see [supported-languages.md](./supported-languages.md))
