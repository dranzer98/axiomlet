# Example plugins

Minimal local plugins that exercise the Plugin API (`pluginApiVersion: 1`).

| File | What it adds |
| --- | --- |
| `no-todo-comments.mjs` | Custom rule `example/no-todo-comments` |
| `plaintext-analyzer.mjs` | Language analyzer for `.txt` (`example-plaintext`) |

## Contract

Each module exports `axiomletPlugin` (or a default object) with:

- `pluginApiVersion: 1`
- optional `rules` array (duck-typed `Rule` objects)
- optional `analyzers` array (duck-typed `LanguageAnalyzer` objects)

Plugins load from the filesystem only (repo-relative path, absolute path, or a package already installed under the repository's `node_modules`). Evaluation never fetches packages from the network.

Builtin rule and analyzer ids cannot be redefined.

These examples read file text from `context.content` (rules) or `request.content` (analyzers) when the CLI supplies a snapshot provider. They do not read candidate working-tree files during `--staged` or `--base` checks. Plugin authors who inspect files themselves should do the same. The Plugin API version stays `1`.

## Try the rule plugin

```yaml
# .axiomlet.yml
version: 1
plugins:
  - ./examples/plugins/no-todo-comments.mjs
rules:
  example/no-todo-comments:
    severity: warning
```

```bash
npx axiomlet check
```

See [docs/plugins.md](../../docs/plugins.md) for the full contract.
