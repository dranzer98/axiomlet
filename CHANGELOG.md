# Changelog

All notable changes to this project are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [1.0.1] - 2026-12-19

### Changed

- README launch wording adds the AI-agent patch hook and the language-tier note for import analysis.

## [1.0.0] - 2026-12-19

### Fixed

- Getting-started first check is a working-tree run after `init`. `--staged` waits until `.axiomlet.yml` is in the index. `--base` uses a local ref that already contains the policy. README install text requires a Git repository for `check`. npm and Marketplace readers are pointed at the five-minute example. The pilot demo starts with a clone because the published package does not ship `examples/`.
- Pilot-demo and basic-project walkthroughs set a local Git identity before `git commit`. The pilot-demo walkthrough creates the temp demo directory before copying the baseline.
- `--base` pilot-demo screenshots and transcripts include the current `Policy source: main` line.

### Changed

- First stable release. Package version set to `1.0.0`; README, Action defaults, and CI/hook pin examples updated toward `1.0.0`. Compatibility docs now describe the 1.0.0 semver guarantee.

## [0.4.3] - 2026-12-19

### Fixed

- `--staged` and `--base` checks with `--allow-package-extensions` read package-name pack YAML from local `node_modules` on disk. Those files are not Git objects, so reading them from the index or base snapshot failed closed even after the opt-in flag.
- `--staged` and `--base` checks load an in-repo `--config` root file from the trusted Git snapshot (index or base/`--policy-ref`) and fail closed if it is missing. A candidate-tree edit to that file cannot weaken the check. Working-tree checks still read `--config` from disk. Paths outside the repository still read from disk.
- C# namespace-only usings such as `using Infra;` resolve to project source when a matching `.cs` file or namespace directory exists, so architecture-boundaries, package-boundaries, and no-forbidden-imports can see the dependency.
- `commit-message` emits an explicit finding when the rule is enabled and `--base` is absent, instead of reporting nothing. `--base` checks still inspect commit subjects.
- README and getting-started five-minute example write the one-rule policy, stage `.axiomlet.yml`, and show the matching CLI output. The example also sets a local Git identity so the first commit can succeed.
- Documented local `examples/pilot-demo` command uses a path that remains valid after `run-demo.sh` changes into a temporary repository.

### Changed

- Package version set to `0.4.3`; README, Action defaults, and CI/hook pin examples updated toward `0.4.3`.

## [0.4.2] - 2026-12-19

### Fixed

- GitHub Action: fail the check step with exit 2 when extra `args` cannot be parsed, instead of dropping the tokens and continuing.
- `--base` and `--staged` checks read `api-documentation`, `config-consistency`, `env-consistency`, and `package-boundaries` package discovery from the selected Git snapshot instead of the working tree.
- `--base` and `--staged` checks load tsconfig/jsconfig path maps from the analysis snapshot, including in-repo relative `extends`.
- `--base` and `--staged` checks resolve package `extends` tsconfig files from local `node_modules` JSON without executing package code.
- `--base` and `--staged` Rust analysis runs `cargo metadata` against a materialized snapshot instead of skipping level-2 crate resolution.
- Root-level trusted plugins copy snapshot sibling files and relative imports, so `--staged` / `--base` no longer fail when the plugin imports `./helper.mjs`.
- Go package imports resolve to a `.go` file in the package directory so architecture and package globs match.
- Java and C# analyzers pick the first source-root candidate that exists in the snapshot instead of always using the first conventional root.
- GitLab CI template: default-branch pipelines compare `CI_COMMIT_BEFORE_SHA` instead of `origin/main`. The job fails closed when that previous SHA is missing, when the base is the current tip, or when the range has no changed files.
- Example plugins `no-todo-comments` and `plaintext-analyzer` read `context.content` / `request.content` when a snapshot provider is present, so `--staged` and `--base` checks do not inspect candidate working-tree files.

### Added

- CI packs the local build and runs both composite Action manifests against a fixture repository without publishing.
- CI also runs a consumer-style Action check that installs the local tarball, writes SARIF, and asserts a forbidden-import finding. This does not install the published npm package.

### Changed

- Package version set to `0.4.2`; README, Action defaults, and CI/hook pin examples updated toward `0.4.2`.

## [0.4.1] - 2026-12-18

### Fixed

- GitHub Action: pass every input through step environment variables. Do not interpolate Action inputs into shell source. Extra `args` are parsed with POSIX quoting (no `eval`, no globbing).
- `--base` and `--staged` checks load in-repo pack YAML from the policy snapshot instead of the working tree.
- `--base` and `--staged` checks execute in-repo plugins from snapshot bytes materialized to a temp directory. They never silently fall back to working-tree plugin code. Missing snapshot modules fail closed.
- `--base` and `--staged` checks load in-repo baseline files from the policy snapshot.
- Relative pack and plugin paths cannot escape the repository root.
- `--base` refs that look like Git options are rejected.

### Added

- `--allow-package-extensions` opt-in so `--staged` / `--base` checks can load package-name packs and plugins from local `node_modules`. Default is fail closed.

### Changed

- Package version set to `0.4.1`; README, Action defaults, and CI/hook pin examples updated toward `0.4.1`.

## [0.4.0] - 2026-12-18

### Added

- First README demo: [`examples/pilot-demo/`](./examples/pilot-demo/) with a passing companion patch, a source-only failing patch, a pull-request-only workflow, and genuine CLI screenshots under [`docs/assets/`](./docs/assets/).

### Changed

- `--base` checks load root and nested `.axiomlet.yml` from the `--base` ref (trusted revision) instead of candidate `HEAD`, so a pull request cannot weaken the rules that judge it. Override with `--policy-ref <rev>` or `--config <path>`. Default and `--staged` checks still load policy from the working tree or index.
- GitHub Action Marketplace branding: Feather `branding.icon` set to `check-square` (was `shield`); `color` remains `blue`.
- Brand assets under [`docs/assets/brand/`](./docs/assets/brand/): replace redrawn geometric SVGs with high-res PNG lockup and symbol crops from the approved original artwork; README showcase uses `logo.png`. Docs clarify that Marketplace Action badges use Feather `branding.icon` (not custom PNGs).
- Package version set to `0.4.0`; README, Action defaults, and CI/hook pin examples updated toward `0.4.0`.

### Fixed

- Example GitHub workflow [`examples/github-workflows/policy.yml`](./examples/github-workflows/policy.yml) now runs on `pull_request` only. The previous `push` to `main` job passed `--base origin/<default-branch>`, which compared the post-push tip to itself, reported 0 files, and exited 0.
- Brand avatar/favicons (`icon-512.png`, `favicon-32.png`, `favicon-16.png`): opaque white background, tighter square crop, and full opacity so the navy mark stays visible on light and dark surfaces (transparent navy-on-empty squares looked blank after the PR #49 symbol crop).

## [0.3.1] - 2026-12-18

### Fixed

- GitHub Action: when `base` is omitted, infer the PR base from `GITHUB_BASE_REF` / `GITHUB_EVENT_PATH`, or fail clearly. Do not fall back to a working-tree-only check that can silently pass on a clean CI checkout.
- `check` loads root/nested `.axiomlet.yml` and validates `generated-files` stamps from the selected Git snapshot (working tree / index / `HEAD`), not always from disk, so dirty working-tree policy or stamp edits cannot silently weaken `--staged` or `--base` checks.

### Changed

- Brand assets: primary horizontal lockup (outlined A + nested plus + wordmark) replaces Concept B tile marks under [`docs/assets/brand/`](./docs/assets/brand/), with SVG icon/mono variants and PNG avatar/favicon sizes.
- Package version set to `0.3.1`; README, Action defaults, and CI/hook pin examples updated toward `0.3.1`.

## [0.3.0] - 2026-12-18

### Added

- GitHub Actions annotations reporter (`--format annotations`) and Markdown job-summary reporter (`--format markdown`), plus [`examples/github-workflows/pr-reports.yml`](./examples/github-workflows/pr-reports.yml).
- Builtin `generated-files` rule for Change consistency: input/output change-set coupling plus optional deterministic stamp validation (local-first; does not run generators).
- Builtin `api-documentation` rule: export-symbol mentions in docs (plus optional docs change-set coupling), deepening path-only `documentation-required`.
- Builtin `env-consistency` rule: env keys used in changed sources must appear in declared catalogs (`.env.example`, etc.).
- Builtin `config-consistency` rule: shared JSON/YAML values across config files and companion change-set requirements (for example lockfiles).
- Config `conditionals` and `profiles` (additive `version: 1`) plus CLI `--profile` for Change consistency policy overlays.
- Richer dependency-path explanations (`explainDependencyPath` / `formatDependencyPathNote`) with re-export, transitive, and alternate-path notes on findings.
- `package-boundaries` workspace discovery (`discover.roots` for `packages/*`, `apps/*`, `libs/*`, and similar), optional `root` shorthand, and `checkTransitive`.
- `architecture-boundaries` `checkTransitive` for reachable disallowed layers.
- Level-1 and level-2 offline Rust and C++ language analyzers (import/include resolution without network or compiler invocation).
- Companion-file modes for relationship rules, plus baseline regression coverage for companion checks.
- GitHub Marketplace listing checklist at [docs/marketplace.md](./docs/marketplace.md).
- Root [`action.yml`](./action.yml) (Marketplace requires repository-root metadata), kept identical to [`action/action.yml`](./action/action.yml).
- Optional `required-tests` `requireInChangeSet` so the mapped test must also appear in the change set (default remains existence on disk).
- Docs section for companion / relationship rules (`required-files`, `required-tests`, `required-migrations`, `changelog-required`, `documentation-required`) as intentionally separate semantics.
- Docs consolidation: architecture pipeline, getting started, troubleshooting, per-rule pages, brand logo assets, and genuine CLI screenshot assets under [`docs/assets/`](./docs/assets/).

### Changed

- Import-aware rules prefer explained hop lists on `Finding.dependencyPath` instead of embedding full paths only in the message text.
- Marketplace docs and CI examples document root Action pins (`uses: dranzer98/axiomlet@...`) alongside path pins.
- Git name-status diffs enable copy detection (`-C`) alongside rename detection (`-M`).
- Staged and base checks analyze Git snapshot file content (not only the working tree) for correctness.
- Package version set to `0.3.0`; README, Action defaults, and CI/hook pin examples updated toward `0.3.0`.
- Corrected the historical 0.1.0 note that claimed annotations shipped with the first release; annotations and markdown reporters land in `0.3.0`.

### Fixed

- Documented Patch completeness (redirected v0.2) as satisfied on `0.2.0`; remaining items are optional polish, not missing features.
- Stabilized snapshot, companion, Rust, and C++ edge cases after language-analyzer and companion-mode landings.

### Compatibility

- Config schema remains `version: 1` (`SUPPORTED_CONFIG_VERSION`).
- Plugin API remains `pluginApiVersion: 1` (`PLUGIN_API_VERSION`).
- See [docs/compatibility.md](./docs/compatibility.md) for what may change vs must not within these versions.

## [0.2.0] - 2026-12-17

### Added

- Architecture command and dependency-path diagnostics (`axiomlet architecture`, `Finding.dependencyPath`).
- Local packs (`packs` in config) with offline YAML loading and merge semantics.
- Governance suite: expired suppressions, commit-subject rules, package-boundary helpers.
- Compatibility documentation for public API, config `version: 1`, and Plugin API v1.
- Broader integration coverage across packs, monorepo, governance, and architecture paths.
- Docs index at [docs/index.md](./docs/index.md).

### Changed

- Package version set to `0.2.0`.
- README and CI/hook pin examples updated toward `0.2.0`.

### Compatibility

- Config schema remains `version: 1` (`SUPPORTED_CONFIG_VERSION`).
- Plugin API remains `pluginApiVersion: 1` (`PLUGIN_API_VERSION`).
- See [docs/compatibility.md](./docs/compatibility.md) for what may change vs must not within these versions.

## [0.1.0] - 2026-03-17

### Added

- Initial public CLI: `init`, `check`, `diff`, `explain`, `baseline`.
- Builtin rules for secrets, licenses, architecture, ownership, and dependency hygiene.
- Config schema `version: 1`, suppressions, baselines, GitHub Action, and GitLab CI examples.
- Plugin API v1 (local modules only).
- JSON and SARIF reporters (human is the default CLI format). A GitHub annotations reporter was never shipped.

[Unreleased]: https://github.com/dranzer98/axiomlet/compare/v1.0.1...HEAD
[1.0.1]: https://github.com/dranzer98/axiomlet/releases/tag/v1.0.1
[1.0.0]: https://github.com/dranzer98/axiomlet/releases/tag/v1.0.0
[0.4.3]: https://github.com/dranzer98/axiomlet/releases/tag/v0.4.3
[0.4.2]: https://github.com/dranzer98/axiomlet/releases/tag/v0.4.2
[0.4.1]: https://github.com/dranzer98/axiomlet/releases/tag/v0.4.1
[0.4.0]: https://github.com/dranzer98/axiomlet/releases/tag/v0.4.0
[0.3.1]: https://github.com/dranzer98/axiomlet/releases/tag/v0.3.1
[0.3.0]: https://github.com/dranzer98/axiomlet/releases/tag/v0.3.0
[0.2.0]: https://github.com/dranzer98/axiomlet/releases/tag/v0.2.0
[0.1.0]: https://github.com/dranzer98/axiomlet/releases/tag/v0.1.0
