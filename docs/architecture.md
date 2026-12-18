# Architecture

Axiomlet separates change selection, language analysis, policy evaluation, and reporting. The core engine does not depend on a particular CLI framework or language parser.

## Pipeline

![Axiomlet check pipeline: Git changes to content providers to analyzers to rules to reporters](./assets/architecture-pipeline.svg)

```text
CLI (init / check / rules / architecture / baseline)
  -> load config (.axiomlet.yml, nested packages, packs, plugins)
  -> Git change set (working tree | --staged | --base <ref>)
  -> FileContentProvider (working-tree | index | HEAD)
  -> language analyzers (normalized imports + diagnostics)
  -> expand analysis graph when rules need import closure
  -> evaluate enabled rules (builtin + plugin)
  -> severity filter, suppressions, optional baseline
  -> reporters (human / json / sarif / annotations / markdown)
  -> exit code
```

## Responsibilities

| Layer | Role |
| --- | --- |
| CLI | Parse args, invoke services, print results, exit codes |
| Config | Load/validate/normalize `.axiomlet.yml`, nested merges, packs |
| Git | Changed paths, renames/copies, read-only snapshot content |
| Analyzers | Language-specific import extraction into a shared model |
| Rules | Deterministic policy checks against the change set + analysis |
| Engine | Orchestrate analysis and rule evaluation |
| Adoption | Suppressions and baselines by stable finding identity |
| Reporters | Format findings for humans and CI |

## Extension points

- **Plugins** (local, offline): custom rules and analyzers via Plugin API v1 ([plugins.md](./plugins.md))
- **Packs**: reusable offline YAML policy fragments ([packs.md](./packs.md))
- **Languages**: register analyzers in the analyzer registry ([supported-languages.md](./supported-languages.md))

## Snapshot content

`--staged` reads the Git index; `--base` reads `HEAD` for file text used in analysis; the default check reads the working tree (including untracked files). Path-only companion `exists` checks use the same provider when wired. See [concepts.md](./concepts.md).

## Non-goals of this layout

- No network in the core engine
- No automatic source edits
- No LLM dependency
