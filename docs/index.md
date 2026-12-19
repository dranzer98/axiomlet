# Axiomlet documentation

Start here for operator and contributor docs. The package README is the first impression; these pages are the learning path and reference.

## By task

| I want to... | Go to |
| --- | --- |
| Run the first companion demo | [pilot-demo](../examples/pilot-demo/) |
| Install and run the first check | [Getting started](./getting-started.md) |
| Understand patch completeness and change sets | [Concepts](./concepts.md) |
| See how the engine is wired | [Architecture](./architecture.md) ([pipeline diagram](./assets/architecture-pipeline.svg)) |
| Configure `.axiomlet.yml` | [Configuration](./configuration.md) |
| Look up a builtin rule | [Rules catalog](./rules.md) |
| See language analyzer coverage | [Supported languages](./supported-languages.md) |
| Wire CI | [CI overview](./ci/index.md) |
| Adopt with suppressions / baselines | [Adoption](./adoption.md), [Baselines](./baselines.md) |
| Debug a failing check | [Troubleshooting](./troubleshooting.md) |

## Guides

| Doc | Topic |
| --- | --- |
| [Getting started](./getting-started.md) | Install, init, first check, reading findings |
| [Concepts](./concepts.md) | What Axiomlet checks and what it does not prove |
| [Architecture](./architecture.md) | CLI → Git → analyzers → rules → reporters |
| [CLI](./cli.md) | Commands and flags |
| [Reporting](./reporting.md) | Human, JSON, SARIF, annotations, markdown |
| [Monorepo](./monorepo.md) | Nested package configs |
| [Packs](./packs.md) | Offline shared YAML packs |
| [Plugins](./plugins.md) | Local Plugin API v1 |
| [Hooks](./hooks.md) | pre-commit, Git hooks, husky |
| [Compatibility](./compatibility.md) | Public API, config, and plugin compatibility |

## Reference

| Doc | Topic |
| --- | --- |
| [Configuration](./configuration.md) | `.axiomlet.yml` schema |
| [Rules](./rules.md) | Builtin rule catalog (per-rule pages under `docs/rules/`) |
| [Supported languages](./supported-languages.md) | Analyzer coverage and limits |
| [CI](./ci/index.md) | GitHub Actions and GitLab CI |
| [Marketplace](./marketplace.md) | GitHub Marketplace Action checklist |
| [Baselines](./baselines.md) | Baseline files for gradual adoption |
| [Troubleshooting](./troubleshooting.md) | Common config, Git, analyzer, and CI issues |

## Release notes

- [CHANGELOG.md](../CHANGELOG.md) - Keep a Changelog history

## Principles (short)

- Deterministic, local-first analysis (no LLM in the core engine)
- Fail closed on unknown config keys and unsupported plugin API versions
- Offline-only `plugins` and `packs` resolution
- Pin npm and Action versions in production CI (see [ci/index.md](./ci/index.md) and [compatibility.md](./compatibility.md))
