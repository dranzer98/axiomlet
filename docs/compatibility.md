# Compatibility

This page describes what Axiomlet treats as **stable** for consumers of the npm package, CLI, config, and Plugin API as of **0.2.0**. It is not a 1.0.0 guarantee. Pre-1.0 minors may still break, but breaking changes must appear in [CHANGELOG.md](../CHANGELOG.md).

## Versioning

Axiomlet follows [semantic versioning](https://semver.org/).

| Surface | Current | Notes |
| --- | --- | --- |
| npm package | `0.2.0` | See CHANGELOG unreleased 0.2.0 notes |
| Config schema | `version: 1` | Only supported schema version |
| Plugin API | `pluginApiVersion: 1` | Only supported plugin contract |

From `0.2.0` onward, prefer **additive** changes in minor releases. Removals or incompatible renames of documented surfaces require a major once the package reaches `1.0.0`. Until then, breaking minors are allowed when called out clearly in the changelog.

## Public package API

The supported import surface is the package root:

```ts
import { /* ... */ } from "axiomlet";
```

Deep imports such as `axiomlet/dist/...` are **unsupported** and may change without notice.

### Documented exports (stable intent)

Consumers may rely on these categories remaining available under semver:

- **Core types:** `Severity`, `Finding`, `ChangeSet`, `Rule`, `RuleContext`, `PolicyEngine`, ...
- **Engine helpers:** `createPolicyEngine`, `defaultPolicyEngine`, `compareFindings`, `hasErrorFindings`, `filterChangeSet`, `analyzeWithImportClosure`, ...
- **Config:** `loadConfig`, `validateRawConfig`, `normalizeConfig`, `SUPPORTED_CONFIG_VERSION`, `ConfigError`, ...
- **Adoption:** suppressions, baselines, identities
- **Git:** `defaultGitClient`, `getRepositoryRoot`, `GitError`, ...
- **Plugins:** `PLUGIN_API_VERSION`, `loadConfiguredPlugins`, ...
- **Packs:** `applyConfiguredPacks`, `loadPack`, ...
- **Rules registry:** `listBuiltinRules`, `getBuiltinRule`, individual builtin rule exports
- **Reporters:** `getReporter`, `REPORT_FORMATS`, ...
- **CLI helpers:** `runCli`, `parseArgs`, exit code constants

New exports may appear in minor releases. Removing or renaming a documented export is a breaking change (major at ≥1.0.0; changelog-noted minor before then).

### Constants

| Export | Meaning |
| --- | --- |
| `SUPPORTED_CONFIG_VERSION` | Must equal `1` for `.axiomlet.yml` / packs |
| `PLUGIN_API_VERSION` | Must equal `1` for plugin modules |

## Plugin API (`pluginApiVersion: 1`)

- Modules must set `pluginApiVersion: 1`.
- Unsupported versions fail plugin load with exit code `2`.
- Duck-typed `Rule` and `LanguageAnalyzer` shapes for v1 are described in [plugins.md](./plugins.md).
- Bump `PLUGIN_API_VERSION` only when the contract breaks (required fields removed/changed incompatibly).

## Config schema (`version: 1`)

### Must not change incompatibly within `version: 1`

- Required top-level `version: 1` and `rules` mapping
- Severity values: `error` \| `warning` \| `info`
- Exit codes: `0` success, `1` error-severity violations (and error analyzer diagnostics on `check`), `2` config/usage/execution errors
- Finding identity used by suppressions and baselines (`ruleId` + `filePath` + line/column + `message`)
- Offline-only resolution for `plugins` and `packs` (no network fetch at evaluation time)
- Nested config merge intent: overlay wins for rules; `exclude` / `suppressions` / `plugins` / `packs` concatenate with de-dupe

### May change additively within `version: 1`

- New optional top-level keys (introduced with docs and changelog), including `conditionals` and `profiles`
- New builtin rule ids and optional rule options
- New CLI commands or `--format` values (for example `--profile`)
- New optional fields on findings (for example `dependencyPath`) when reporters remain backward compatible

### Requires a new config `version`

- Removing or renaming existing top-level keys
- Changing merge semantics in a way that alters effective policy for the same YAML
- Changing finding identity so existing baselines/suppressions no longer match

Unknown top-level keys continue to be **rejected** (fail closed).

## CLI and Action pins

Pin both the GitHub Action ref (or GitLab job) and the npm package version in CI. Prefer release tags over moving branches. See [ci.md](./ci/index.md).

## What is not guaranteed

- Exact human reporter wording (aside from structured fields)
- Analyzer diagnostic message text
- Internal module layout under `src/` / `dist/` beyond the public export map
- Behavior of undocumented flags or experimental examples
