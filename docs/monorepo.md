# Monorepo configuration

Axiomlet supports nested package policies via additional `.axiomlet.yml` files under the repository root. A root config is still required (discovered at the Git root when you run `check`).

## How packages are selected

For each changed file, Axiomlet walks from the file's directory up to the repository root and loads every `.axiomlet.yml` on that path from the policy source for the run (working tree, index, trusted `--base` revision, `--policy-ref`, or root `--config` plus nested files from that revision). Layers merge **root first, then nested** (deeper wins). Changed files are partitioned by their **nearest** config directory so each package evaluates with its own effective policy. A nested package cannot disable a root rule on a `--base` check unless that disable already exists on the trusted revision.

Globs (`include`, `exclude`, suppression `paths`, and `baseline`) are always **repository-relative**, including in nested files.

## Merge / override semantics

| Field | Merge rule |
| --- | --- |
| `version` | Must be `1` in every file |
| `rules` | Start from parent; nested entries **replace** the whole rule entry by id |
| `rules.<id>: false` | Disables an inherited rule for that package (and deeper overlays) |
| `include` | Nested replaces parent when non-empty; otherwise inherit |
| `exclude` | Concatenate parent then nested (de-duplicated, order preserved) |
| `languages` | Shallow merge; nested keys win |
| `suppressions` | Concatenate parent then nested (every entry still needs `reason`) |
| `baseline` | Nested replaces when non-empty; otherwise inherit. Paths are repo-relative |
| `plugins` | Concatenate parent then nested (de-duplicated, order preserved). Paths are repo-relative |

Disable example in `packages/app/.axiomlet.yml`:

```yaml
version: 1
rules:
  naming-conventions: false
  no-forbidden-imports:
    severity: warning
    options:
      forbidden:
        - lodash
```

## Example layout

```text
.axiomlet.yml                 # root policies
packages/
  app/
    .axiomlet.yml             # app overrides
    src/...
  lib/
    .axiomlet.yml             # lib overrides
    src/...
```

Root:

```yaml
version: 1
rules:
  protected-paths:
    severity: warning
    options:
      paths:
        - "**/generated/**"
  no-forbidden-imports:
    severity: error
    options:
      forbidden:
        - lodash
```

`packages/app/.axiomlet.yml`:

```yaml
version: 1
suppressions:
  - rule: no-forbidden-imports
    reason: App still uses lodash until the shared SDK ships
    paths:
      - "packages/app/src/legacy/**"
rules:
  file-scope:
    severity: error
    options:
      allow:
        - "packages/app/**"
```

## Suppressions and baselines

- Config suppressions from every layer in the chain apply to that package's findings (concatenated).
- Inline suppressions still work and are applied after package config suppressions.
- Package or root `baseline:` files filter findings for the nearest partition that inherits or sets them.
- `axiomlet check --baseline` / `--update-baseline` still write and apply a **single** CLI/global baseline relative to the repository root.

See [adoption.md](./adoption.md) for identity, suppressions, and baseline details.

## Human reporter

When nested configs participate, the preamble may include:

```text
Nested package configs: 2
```
