# Plugins

Axiomlet can load **local plugins** that contribute custom policy rules and language analyzers. Plugins keep the core engine deterministic and offline: modules are resolved from the filesystem only (repository-relative paths, absolute paths, or packages already installed under the repository's `node_modules`). Evaluation never fetches packages from the network.

Working-tree checks import plugin modules from disk. `--staged` and `--base` checks copy in-repo plugin files from the policy snapshot into a temp directory and import that copy. Directory plugins copy their snapshot directory tree. Root-level plugins also copy snapshot files in the repository root and relative imports reachable from the plugin module. If trust cannot be established, the check fails closed (exit `2`). It does not fall back to working-tree plugin code. Package-name plugins require `--allow-package-extensions` on `--staged` and `--base` checks.

Trusted plugin **code** is not enough if the plugin then reads files itself. `RuleContext.content` and `AnalyzeRequest.content` are the snapshot-aware readers (`readText` / `exists`). `--staged` supplies the index; `--base` supplies `HEAD`. Plugin rules and analyzers that inspect file text must use those providers when present. Reading `node:fs` paths under `repositoryRoot` sees the candidate working tree and can hide or invent findings on a trusted check. The shipped example plugins follow this rule. `pluginApiVersion` stays `1`; `content` was already part of the rule and analyzer contracts.

Absolute plugin paths remain allowed on working-tree checks so an operator can load a module from outside the repository. `--staged` and `--base` reject absolute paths that sit outside the repository, because those files are not Git objects in the trusted snapshot.

## Configure

```yaml
version: 1

plugins:
  - ./tools/axiomlet-plugins/team-rules.mjs
  # or a locally installed package name:
  # - @acme/axiomlet-plugin

rules:
  team/no-todo-comments:
    severity: warning
```

In nested monorepos, `plugins` arrays **concatenate** root → package (de-duplicated, order preserved). Specifiers stay repository-relative, like other globs.

`axiomlet check` reports `Plugins loaded: N` in the human preamble when at least one module loads.

## Module contract (`pluginApiVersion: 1`)

Export either:

- named `axiomletPlugin`, or
- a `default` export object

```js
export const axiomletPlugin = {
  pluginApiVersion: 1,
  rules: [/* Rule objects */],
  analyzers: [/* LanguageAnalyzer objects */],
};
```

| Field | Required | Description |
| --- | --- | --- |
| `pluginApiVersion` | yes | Must be `1` |
| `rules` | no | Array of duck-typed `Rule` objects |
| `analyzers` | no | Array of duck-typed `LanguageAnalyzer` objects |

At least one of `rules` or `analyzers` must be non-empty.

### Rule shape

| Member | Type | Notes |
| --- | --- | --- |
| `id` | `string` | Unique across builtins and plugins |
| `description` | `string` | Shown by `axiomlet rules` (builtins) and findings |
| `defaultSeverity` | `error` \| `warning` \| `info` | Used when config omits severity |
| `validateOptions(options)` | `function` | Throw on invalid options; return normalized options |
| `evaluate(context)` | `function` | Sync or async; return `Finding[]`. Read files through `context.content` when it is present |

### Analyzer shape

| Member | Type | Notes |
| --- | --- | --- |
| `id` | `string` | Unique across builtins and plugins |
| `extensions` | `string[]` | Non-empty list (for example `[".txt"]`) |
| `supports(filePath)` | `function` | Whether this analyzer handles the path |
| `analyze(request)` | `function` | Async; return `{ files: AnalyzedFile[] }`. Read files through `request.content` when it is present |

Builtin rule ids and builtin analyzer ids (`typescript`, `javascript`, `python`, `go`, `java`, `csharp`, `rust`, `cpp`) cannot be redefined. Duplicate ids across plugins also fail the run with exit code `2`.

## Load failures

Missing modules, import errors, unsupported `pluginApiVersion`, invalid shapes, and id collisions are **configuration / execution errors** (exit code `2`), not policy violations.

## Examples

See [examples/plugins/](../examples/plugins/) for a custom rule (`example/no-todo-comments`) and a `.txt` analyzer (`example-plaintext`).

## Library API

The published package exports helpers for hosts that want to validate or load plugins themselves:

- `PLUGIN_API_VERSION`
- `extractPluginExport` / `validatePluginShape`
- `resolvePluginPath` / `loadPluginsFromPaths` / `loadConfiguredPlugins`
