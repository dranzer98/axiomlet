# Axiomlet documentation

Start here for operator and contributor docs. The package README covers a quick tour; this index links the deeper pages.

## Guides

| Doc | Topic |
| --- | --- |
| [Concepts](./concepts.md) | What Axiomlet is for and how a check works |
| [Configuration](./configuration.md) | `.axiomlet.yml` schema, nested configs, suppressions |
| [Rules](./rules.md) | Builtin rule catalog and options |
| [CLI](./cli.md) | Commands, including `architecture` |
| [Reporting](./reporting.md) | Human, JSON, SARIF, annotations, markdown, and `dependencyPath` |
| [Supported languages](./supported-languages.md) | Analyzer coverage |
| [Adoption](./adoption.md) | Suppressions and baselines |
| [Monorepo](./monorepo.md) | Nested package configs |
| [Packs](./packs.md) | Offline shared YAML packs |
| [Plugins](./plugins.md) | Local Plugin API v1 |
| [CI](./ci.md) | GitHub Actions and GitLab CI |
| [Marketplace](./marketplace.md) | GitHub Marketplace Action listing checklist |
| [Hooks](./hooks.md) | pre-commit, Git hooks, husky |
| [Compatibility](./compatibility.md) | Public API, config, and plugin compatibility guarantees |

## Release notes

- [CHANGELOG.md](../CHANGELOG.md) - Keep a Changelog history, including the unreleased 0.2.0 section

## Principles (short)

- Deterministic, local-first analysis (no LLM in the core engine)
- Fail closed on unknown config keys and unsupported plugin API versions
- Offline-only `plugins` and `packs` resolution
- Pin npm and Action versions in production CI (see [ci.md](./ci.md) and [compatibility.md](./compatibility.md))
