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

Load config, detect Git changes, analyze, evaluate enabled rules, and print findings.

| Option | Description |
| --- | --- |
| `--staged` | Use staged changes only |
| `--base <ref>` | Compare against a Git ref (mutually exclusive with `--staged`) |
| `--format human\|json\|sarif` | Output format (default: `human`) |
| `--severity <level>` | Minimum severity to report: `error`, `warning`, or `info` (default: `info`) |

Without `--staged` or `--base`, Axiomlet uses the default working-tree change detection against `HEAD`.

**Exit codes**

| Code | Meaning |
| --- | --- |
| `0` | Success / no error-severity findings after the severity filter |
| `1` | Error-severity policy violations |
| `2` | Configuration, usage, or execution error |

JSON mode (`--format json`) writes a single JSON document to stdout (no human preamble). SARIF mode (`--format sarif`) writes a SARIF 2.1.0 document for GitHub code scanning. Errors still go to stderr with exit `2`. Format details: [reporting.md](./reporting.md).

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
axiomlet check --format json --severity warning
axiomlet check --format sarif
axiomlet rules
```
