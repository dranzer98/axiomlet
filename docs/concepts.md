# Concepts

Axiomlet is a **deterministic engineering policy checker**. Teams write explicit rules in `.axiomlet.yml`; Axiomlet evaluates those rules against **Git changes** in the repository and reports structured findings.

**Check the patch, not just the code.** The primary question is whether the selected change set satisfies explicit companion and policy requirements, not whether every file in the tree would pass a whole-program linter.

## What Axiomlet checks

- Architectural drift (layer and package boundaries, forbidden imports, allowlists, cycles)
- Protected and generated paths
- Companion requirements: tests, files, migrations, changelog, documentation (presence and/or inclusion in the patch)
- Change-scope policies (`file-scope`, ownership, naming, commit subjects for `--base` ranges)
- Optional consistency rules (API docs, env/config alignment) when enabled

It complements ESLint, Semgrep, SonarQube, and test runners. It does **not** replace them, and it does **not** rewrite your source.

## Patch completeness

Several rules ask whether a change is *complete* relative to configured companions:

| Mode | Meaning |
| --- | --- |
| `exists` | Companion path is present in the selected snapshot |
| `changed` | Companion path appears in the current change set |
| `exists-and-changed` | Both |

Modes check presence and/or patch inclusion only. They do **not** prove that tests are adequate, migrations are correct, or docs are accurate.

## Policy versus analyzers

- **Filesystem / Git rules** apply to any changed path (protected paths, companions, ownership, naming, commit messages).
- **Import-aware rules** need language analyzers that produce normalized import edges (architecture, package boundaries, forbidden imports, allowlists, cycles).

The policy engine stays language-agnostic; analyzers are pluggable. See [supported-languages.md](./supported-languages.md) and [architecture.md](./architecture.md).

## Core principles

| Principle | Meaning |
| --- | --- |
| Deterministic | Same selected snapshot, trusted policy, and trusted extensions produce the same findings |
| Local-first | Core engine needs no network |
| No LLM | Core does not call models or external APIs |
| Language-agnostic core | Policy evaluation is separate from language parsers |
| Explainable | Every finding names the rule, location, and reason |
| Read-only | Never modifies source files |
| Incremental | Analyzes changed files (and import closure when needed) |

## Working tree, staged, and base

| Mode | Changed paths | File text, companion `exists`, generated stamps, content rules, tsconfig maps | Policy (`.axiomlet.yml`) |
| --- | --- | --- | --- |
| Default | Working tree vs `HEAD` (includes untracked) | Working tree | Working tree |
| `--staged` | Index vs `HEAD` | Git index | Git index |
| `--base <ref>` | Diff against that ref | `HEAD` (committed tip of the evaluated range) | The `--base` ref (trusted revision) |

Deleted seeds are skipped for content analysis. Missing or binary reads become structured failures or analyzer diagnostics.

`--base` checks load root and nested `.axiomlet.yml` from the trusted revision (the `--base` ref by default). In-repo pack YAML, in-repo plugin modules, and in-repo baseline files also load from that trusted revision. A pull request cannot weaken the rules that judge it by editing those files on candidate `HEAD`. Override with `--policy-ref <rev>` (for example `HEAD` to preview candidate policy) or `--config <path>` for an explicit root file. On `--staged` and `--base`, an in-repo `--config` path is read from the same trusted snapshot. Package-name packs and plugins are not Git objects; `--base` and `--staged` fail closed unless `--allow-package-extensions` is set. `generated-files` stamp verification still uses the analysis snapshot. Local `axiomlet check` keeps working-tree policy, packs, and plugins so day-to-day edits stay immediate. `--staged` reads policy, packs, plugins, and baselines from the index.

## How a check works

![Axiomlet check pipeline: Git changes to content providers to analyzers to rules to reporters](./assets/architecture-pipeline.svg)

1. Discover the Git repository root and compute a **change set** (working-tree, `--staged`, or `--base <ref>`). Diffs use Git rename (`-M`) and copy (`-C`) detection; copies appear as added at the destination.
2. Load the root `.axiomlet.yml` (plus nested package configs) from the policy source for that mode: working tree, index, trusted `--base` revision, `--policy-ref`, or `--config`.
3. Partition changed files by nearest config, merge root→package policies, and apply each effective `include` / `exclude`.
4. Load configured local plugins (custom rules and analyzers). Working-tree checks import modules from disk. `--staged` and `--base` checks import in-repo plugins from the selected policy snapshot, never from a silent working-tree fallback.
5. Run language analyzers on the change set (shared analysis graph, including plugin analyzers). File bytes come from a content provider matched to the change mode.
6. Evaluate enabled rules per package partition (builtin + plugin rules).
7. Filter by `--severity`, apply suppressions and optional baselines, format with the selected reporter, and set the exit code.

See also [architecture.md](./architecture.md).

## Findings

Each finding includes:

- Rule ID and severity (`error` | `warning` | `info`)
- File path, and line/column when available
- Human-readable message and optional remediation (`suggestion`)
- Optional `dependencyPath` hop list when a rule explains how A reaches B

Stable finding identity powers suppressions and baselines. See [reporting.md](./reporting.md), [adoption.md](./adoption.md), and [baselines.md](./baselines.md).

Exit codes for `axiomlet check`:

- `0`: no **error**-severity findings remain after filters; no error analyzer diagnostics
- `1`: one or more error-severity violations or error analyzer diagnostics
- `2`: configuration, usage, or execution error

## What Axiomlet does not attempt to prove

- Not an AI code reviewer
- Not a hosted dashboard or SaaS product
- Not a formatter or auto-fixer
- Not a substitute for your unit/integration test suite (companions check presence/inclusion, not adequacy)
- Not full compiler / rustc / libclang resolution (see analyzer limits)
- Not a multi-language linter beyond the shipped analyzers ([supported-languages.md](./supported-languages.md))

## Remaining limits

- rustc is not invoked. libclang is not invoked.
- tsconfig files that resolve outside the repository are skipped.
- Absolute pack or plugin paths remain allowed on working-tree checks.
- `--config` paths outside the repository still read from disk on every mode.

See [troubleshooting.md](./troubleshooting.md) for operator notes on these limits.
