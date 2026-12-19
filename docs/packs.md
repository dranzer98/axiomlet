# Policy packs

Policy packs share reusable rule sets and related config fragments across repositories. Packs are **local and offline**: Axiomlet resolves them from the filesystem only (repository-relative paths, pack directories, or packages already installed under the repository's `node_modules`). Evaluation never fetches packs from the network.

`--base` checks load the `packs` list and in-repo pack YAML from the trusted revision. `--staged` checks load in-repo pack YAML from the index. Working-tree checks still read pack files from disk. Package-name packs resolve from local `node_modules` on working-tree checks; `--base` and `--staged` fail closed unless `--allow-package-extensions` is set. With that flag, package pack YAML is read from disk because those files are not Git objects.

Absolute pack paths remain allowed on working-tree checks so an operator can load YAML from outside the repository. `--staged` and `--base` reject absolute paths that sit outside the repository, because those files are not Git objects in the trusted snapshot.

## Configure

```yaml
version: 1

packs:
  - ./packs/typescript-strict
  # or a YAML file:
  # - ./packs/security.yml
  # or a locally installed package name:
  # - @acme/axiomlet-pack-ts

rules:
  # Repository config overlays pack defaults (repo wins on conflicts)
  naming-conventions:
    severity: error
```

In nested monorepos, `packs` arrays **concatenate** root → package (de-duplicated, order preserved), same as `plugins`.

`axiomlet check` reports `Packs loaded: N` in the human preamble when at least one pack loads.

## Pack format

A pack is a YAML document:

| Specifier | Resolution |
| --- | --- |
| `./file.yml` / `.yaml` | That file |
| `./directory/` | `axiomlet.pack.yml` (preferred), else `pack.yml` |
| Bare package name | Resolve from local `node_modules`, then `package.json` field `axiomletPack` or default `axiomlet.pack.yml` |

```yaml
version: 1
id: typescript-strict
description: Optional summary

rules:
  no-forbidden-imports:
    severity: error
    options:
      forbidden:
        - lodash

exclude:
  - "**/*.gen.ts"
```

| Field | Required | Description |
| --- | --- | --- |
| `version` | yes | Must be `1` |
| `id` | yes | Non-empty pack id (for errors and diagnostics) |
| `description` | no | Human summary |
| `rules` | yes | Same shape as `.axiomlet.yml` (may be `{}`) |
| `include` / `exclude` / `languages` / `suppressions` / `baseline` / `plugins` | no | Same semantics as repository config |

Nested `packs` inside a pack are **rejected** (compose packs from the repository config instead). Relative `plugins` entries inside a pack are rewritten to repository-relative paths when the pack loads.

## Merge order

1. Load each pack in `packs` order (later packs overlay earlier packs).
2. Overlay the repository / package `.axiomlet.yml` (repo wins).

Failures (missing path, invalid YAML, bad schema, remote URL) produce a configuration error and exit code `2`.

## Example

See [`examples/packs/typescript-strict/`](../examples/packs/typescript-strict/).
