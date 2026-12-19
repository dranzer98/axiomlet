# Architecture

Axiomlet separates change selection, language analysis, policy evaluation, and reporting. The core engine does not depend on a particular CLI framework or language parser.

## Pipeline

![Axiomlet check pipeline: Git changes to content providers to analyzers to rules to reporters](./assets/architecture-pipeline.svg)

```text
CLI (init / check / rules / architecture / baseline)
  -> Git change set (working tree | --staged | --base <ref>)
  -> FileContentProvider (working-tree | index | HEAD) for analysis
  -> load config (.axiomlet.yml, nested packages) from the policy source
     (working tree | index | --base ref | --policy-ref | --config path)
  -> packs / plugins (working tree on default checks; policy snapshot on --staged / --base)
  -> language analyzers (normalized imports + diagnostics)
  -> expand analysis graph when rules need import closure
  -> evaluate enabled rules (builtin + plugin; stamps use the snapshot)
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

`--staged` reads the Git index; `--base` reads `HEAD` for analysis; the default check reads the working tree (including untracked files). Analysis providers supply:

- Analyzer / rule file bytes and companion `exists`
- `generated-files` stamp membership and hashes
- Content-reading rules (`api-documentation`, `config-consistency`, `env-consistency`, `package-boundaries` discovery)
- TypeScript/JavaScript tsconfig path maps (`compilerOptions.paths`, in-repo relative `extends`, and local `node_modules` package `extends`)

Policy text is loaded separately. Default checks use the working tree. `--staged` checks use the index. `--base` checks load root and nested `.axiomlet.yml` from the `--base` ref (or `--policy-ref`). An in-repo `--config` file follows that same trusted snapshot on `--staged` and `--base`. Working-tree `--config` still reads disk. In-repo pack YAML, plugin modules, and baselines follow the policy snapshot. See [concepts.md](./concepts.md).

## Non-goals of this layout

- No network in the core engine
- No automatic source edits
- No LLM dependency
