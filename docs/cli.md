# CLI reference

```bash
axiomlet <command> [options]
```

## Commands

### `axiomlet init`

Scaffold a starter `.axiomlet.yml` at the Git repository root (or current working directory if not inside a Git repo).

| Option | Description |
| --- | --- |
| `--force` | Overwrite an existing `.axiomlet.yml` |

Exit `2` if the file already exists and `--force` was not passed.

### `axiomlet check`

Load config, detect Git changes, analyze, evaluate enabled rules, apply suppressions and optional baseline filters, and print findings.

| Option | Description |
| --- | --- |
| `--staged` | Use staged changes only |
| `--base <ref>` | Compare against a Git ref (mutually exclusive with `--staged`). Diffs enable rename (`-M`) and copy (`-C`) detection. Policy, in-repo packs, plugins, and baselines are loaded from this ref unless `--policy-ref` or `--config` overrides the root policy file. |
| `--policy-ref <ref>` | Load root and nested `.axiomlet.yml` from this Git revision. Default for `--base` is the `--base` ref. In-repo packs, plugins, and baselines follow the same revision. |
| `--allow-package-extensions` | On `--staged` / `--base`, allow package-name packs and plugins from local `node_modules`. Default is fail closed. |
| `--config <path>` | Load the root policy file from this path. Working-tree checks read the named file from disk. `--staged` and `--base` load an in-repo `--config` file from the trusted snapshot (index, `--base` ref, or `--policy-ref`) and fail closed if it is missing. A path outside the repository still reads from disk. Nested configs still follow `--policy-ref` / `--base` when those are set. |
| `--format human\|json\|sarif\|annotations\|markdown` | Output format (default: `human`) |
| `--severity <level>` | Minimum severity to report: `error`, `warning`, or `info` (default: `info`) |
| `--baseline [path]` | Exclude findings listed in a baseline file (default / config path when omitted) |
| `--profile <name>` | Enable a named config profile (repeatable; comma-separated names allowed). See [configuration.md](./configuration.md) |
| `--no-baseline` | Ignore configured and CLI baseline paths |
| `--update-baseline [path]` | Rewrite the baseline from current findings (after suppressions), then apply it |

Without `--staged` or `--base`, Axiomlet uses the default working-tree change detection against `HEAD`.

**Exit codes**

| Code | Meaning |
| --- | --- |
| `0` | Success / no error-severity findings after severity, suppression, and baseline filters |
| `1` | Error-severity policy violations |
| `2` | Configuration, usage, or execution error |

JSON mode (`--format json`) writes a single JSON document to stdout (no human preamble). SARIF mode (`--format sarif`) writes a SARIF 2.1.0 document for GitHub code scanning. Annotations mode (`--format annotations`) writes GitHub Actions workflow commands for inline PR annotations. Markdown mode (`--format markdown`) writes a job-summary-friendly Markdown report. Errors still go to stderr with exit `2`. Format details: [reporting.md](./reporting.md). Suppressions and baselines: [adoption.md](./adoption.md).

Analyzer diagnostics (parse/read failures) are included in human, JSON, SARIF, annotations, and markdown output. Error-severity diagnostics cause exit `1`.

### `axiomlet architecture`

Report the change-set import graph: edges, cycles touching changed files, optional layer/package group membership from enabled `architecture-boundaries` / `package-boundaries` config, and analyzer diagnostics. Does not evaluate policy violations (exit `0` unless config/Git/analysis fails with `2`).

| Option | Description |
| --- | --- |
| `--staged` / `--base <ref>` | Same change selection as `check` |
| `--format human\|json` | Output format (default: `human`). SARIF is not supported. |

### `axiomlet baseline update`

Write a baseline snapshot of current findings (after suppressions).

| Option | Description |
| --- | --- |
| `--staged` / `--base <ref>` | Same change selection as `check` |
| `--output <path>` | Baseline output path (default: config `baseline` or `.axiomlet-baseline.json`) |
| `--severity <level>` | Minimum severity included in the snapshot |

Equivalent to `axiomlet check --update-baseline` for the write step; exits `0` when the baseline file is written successfully.

### `axiomlet rules`

List builtin rules with id, default severity, and description.

### `axiomlet help` / `axiomlet --help` / `-h`

Show usage.

### `axiomlet version` / `axiomlet --version` / `-V`

Show package name and version (from `package.json`).

## Examples

```bash
axiomlet init
axiomlet check
axiomlet check --staged
axiomlet check --base main
axiomlet check --base origin/main --policy-ref HEAD
axiomlet check --base origin/main --config policy.yml
axiomlet check --base origin/main --config /trusted/.axiomlet.yml
axiomlet check --format json --severity warning
axiomlet check --format sarif
axiomlet architecture
axiomlet architecture --format json --base main
axiomlet check --baseline
axiomlet check --update-baseline
axiomlet baseline update --output .axiomlet-baseline.json
axiomlet rules
```
