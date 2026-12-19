# Configuration

Axiomlet reads **`.axiomlet.yml`** from the repository root (preferred when running inside a Git repo). Nested packages may add their own `.axiomlet.yml` files; see [monorepo.md](./monorepo.md) for merge and override rules.

During `check`, analysis bytes still follow the change-set snapshot: working tree by default, the index with `--staged`, or `HEAD` with `--base`. Content-reading rules and tsconfig path maps use that same analysis snapshot. Policy loading is separate:

- Default `axiomlet check` reads root and nested `.axiomlet.yml` from the working tree.
- `--staged` reads policy from the Git index.
- `--base <ref>` reads policy from that trusted revision (not from candidate `HEAD`). A PR cannot dilute the rules that judge it. In-repo packs, plugins, and baselines follow that revision.
- `--policy-ref <rev>` loads policy from an explicit Git revision (use `HEAD` when you need to preview candidate policy on a `--base` range).
- `--config <path>` loads the root policy file from an explicit path. Working-tree checks read that file from disk. `--staged` and `--base` load an in-repo `--config` file from the trusted snapshot (index, `--base` ref, or `--policy-ref`) and fail closed if it is missing from that snapshot. A candidate-tree edit to the named file cannot weaken those checks. Paths outside the repository still read from disk. Nested package configs still follow the trusted revision when `--base` or `--policy-ref` is set.

Unstaged edits to `.axiomlet.yml` do not affect `--staged` checks. Dirty working-tree policy also does not affect `--base` checks. If the trusted revision has no `.axiomlet.yml`, `--base` fails closed (exit `2`). Land policy on the target branch first, or pass `--policy-ref HEAD` for a bootstrap PR that introduces Axiomlet.

Scaffold a starter file with:

```bash
axiomlet init
# overwrite an existing file:
axiomlet init --force
```

## Schema overview

```yaml
version: 1

# Optional: limit which changed paths are considered
include: []
exclude: []

# Optional: language-specific settings
languages: {}

# Optional: explained exceptions (reason required on every entry)
suppressions: []

# Optional: path to a baseline file of known findings
baseline: ""

# Optional: local policy packs (paths, directories, or installed package names)
packs: []

# Optional: local plugin modules (paths or installed package names)
plugins: []

# Optional: conditional rule overlays (matched after packs)
conditionals: []

# Optional: named profiles (enabled with --profile)
profiles: {}

rules:
  <rule-id>:
    severity: error   # error | warning | info (optional; defaults per rule)
    options: {}       # rule-specific; validated per rule
```

### Top-level keys

| Key | Required | Description |
| --- | --- | --- |
| `version` | yes | Must be `1` |
| `rules` | yes | Map of rule id → severity/options. Empty map is allowed (no rules run). |
| `include` | no | Glob list; when non-empty, only matching changed paths are considered |
| `exclude` | no | Glob list; matching changed paths are dropped |
| `languages` | no | Mapping of language id → settings. TypeScript may set `typescript.tsconfig` (repo-relative path to a tsconfig/jsconfig). When omitted, Axiomlet walks up from each source file to the nearest `tsconfig.json` / `jsconfig.json` within the repository and uses its `compilerOptions.paths` / `baseUrl` for alias resolution. Rust may set `rust.cargoMetadata` (`true` by default) to allow offline `cargo metadata --no-deps --offline`. C/C++ may set `cpp.compileCommands` (repo-relative `compile_commands.json`) and/or `cpp.includePaths` (repo-relative `-I` directories); when `compileCommands` is omitted, a root `compile_commands.json` is auto-discovered when present. |
| `suppressions` | no | Array of exceptions. Each entry requires `rule` and a non-empty `reason`; optional `paths` globs and optional `expires` (`YYYY-MM-DD`). See [adoption.md](./adoption.md) and [baselines.md](./baselines.md). |
| `baseline` | no | Repository-relative path to a baseline JSON file of known findings. See [adoption.md](./adoption.md) and [baselines.md](./baselines.md). |
| `plugins` | no | Array of local plugin module paths or package names. See [plugins.md](./plugins.md). |
| `packs` | no | Array of local policy pack paths, directories, or package names. See [packs.md](./packs.md). |
| `conditionals` | no | Array of `{ when, rules }` overlays. Matched entries merge into `rules` after packs (see below). |
| `profiles` | no | Mapping of profile name → `{ rules }`. Selected with CLI `--profile` (see below). |

Unknown top-level keys are rejected with a clear error.

### Conditionals and profiles

Additive within config `version: 1`. Application order for a check run:

1. Load and merge nested configs
2. Expand `packs`
3. Apply selected `--profile` overlays (left-to-right)
4. Apply matching `conditionals` (left-to-right)
5. Evaluate enabled rules

**Conditionals** activate when `when.paths` matches any active change-set path and/or when `when.env` equals the process environment:

```yaml
conditionals:
  - when:
      paths:
        - "schemas/**"
        - "proto/**"
    rules:
      generated-files:
        severity: error
        options:
          groups:
            - inputs: ["schemas/**"]
              outputs: ["src/generated/**"]
  - when:
      env:
        CI: "true"
    rules:
      env-consistency:
        severity: error
        options:
          declared: [".env.example"]
```

**Profiles** are named rule overlays for intentional policy modes (for example CI-strict):

```yaml
profiles:
  strict:
    rules:
      config-consistency:
        severity: error
        options:
          groups:
            - type: companions
              when: ["package.json"]
              require: ["pnpm-lock.yaml"]
```

```bash
axiomlet check --profile strict
axiomlet check --profile=strict,ci
```

### Rule entries

| Field | Description |
| --- | --- |
| `severity` | Overrides the rule's default severity |
| `options` | Validated by the rule. Extra keys are rejected |
| `false` | In nested configs, disables an inherited rule id |

Only rules listed under `rules` are enabled (after nested merges). Builtin rule ids:

- `no-forbidden-imports`
- `dependency-allowlist`
- `architecture-boundaries`
- `package-boundaries`
- `no-circular-dependencies`
- `protected-paths`
- `generated-files`
- `api-documentation`
- `env-consistency`
- `config-consistency`
- `required-tests`
- `required-files`
- `required-migrations`
- `file-scope`
- `ownership`
- `naming-conventions`
- `changelog-required`
- `documentation-required`
- `commit-message`

See [rules.md](./rules.md) for options for each rule.

## Full example

```yaml
version: 1

exclude:
  - "**/*.md"

rules:
  no-forbidden-imports:
    severity: error
    options:
      forbidden:
        - "@app/infrastructure/*"
        - lodash

  architecture-boundaries:
    severity: error
    options:
      layers:
        - name: domain
          paths:
            - "src/domain/**"
          mayImport:
            - domain

        - name: application
          paths:
            - "src/application/**"
          mayImport:
            - domain
            - application

        - name: infrastructure
          paths:
            - "src/infrastructure/**"
          mayImport:
            - domain
            - application
            - infrastructure

  protected-paths:
    severity: warning
    options:
      paths:
        - "src/generated/**"

  required-tests:
    severity: error
    options:
      mappings:
        - source: "src/**/*.ts"
          test: "tests/**/*.test.ts"
      # requireInChangeSet: true  # optional; default is existence on disk only

  file-scope:
    severity: error
    options:
      allow:
        - "src/**"
        - "tests/**"
      deny:
        - "src/generated/**"
```

## Validation

Invalid YAML, wrong types, unknown keys, or rule option mistakes produce exit code `2` with a message that names the config path and the problem. Fix the config and re-run; Axiomlet never “best-effort” skips invalid rule options.

## Globs

Path matching uses Axiomlet’s shared glob helper (POSIX-style `*` / `**` patterns against repository-relative paths). Patterns are matched against change paths as reported by Git (forward slashes).
