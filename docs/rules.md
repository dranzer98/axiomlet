# Builtin rules

List installed rules and defaults:

```bash
axiomlet rules
```

All rules are deterministic, read-only, and independently testable. Enable a rule by listing it under `rules` in `.axiomlet.yml`.

Findings carry an optional `suggestion` remediation string. Builtin rules set short remediations where useful; human and SARIF reporters always print remediation text (rule suggestion or a stable default). See [reporting.md](./reporting.md).

---

## `no-forbidden-imports`

**Default severity:** `error`

Prevent importing configured prohibited modules or dependency paths.

### Options

| Key | Type | Required | Description |
| --- | --- | --- | --- |
| `forbidden` | `string[]` | yes | Glob patterns matched against import specifiers and resolved paths |
| `ignoreTypeOnly` | `boolean` | no | When `true` (default), skip `import type` / type-only bindings. Set `false` to enforce on type-only imports too. |

Literal patterns (no `*` wildcards) also match subpaths: `lodash` matches `lodash/get`. Use an explicit glob when you need a different shape.

TypeScript ESM specifier paths (`.js` in source, `.ts` on disk) are normalized before matching. Path aliases from tsconfig/jsconfig and indirect targets reached only through barrel re-exports are included.

### Example

```yaml
no-forbidden-imports:
  severity: error
  options:
    forbidden:
      - lodash
      - "@app/infrastructure/*"
```

---

## `package-boundaries`

**Default severity:** `error`

Define allowed dependency directions between repository packages (path-glob groups). Same matching and re-export attribution as `architecture-boundaries`. Findings always attach a `dependencyPath` hop list when a resolved edge is known; messages note re-export vs transitive reach. Use `checkTransitive: true` to also flag disallowed packages reachable through intermediate imports (not only direct / barrel edges).

### Options

| Key | Type | Required | Description |
| --- | --- | --- | --- |
| `packages` | `array` | no* | Explicit package definitions |
| `discover` | `array` | no* | Workspace-style directory discovery (see below) |
| `ignoreTypeOnly` | `boolean` | no | When `true` (default), skip type-only imports |
| `checkTransitive` | `boolean` | no | When `true`, BFS the import graph for reachable disallowed packages (default `false`) |

\*Provide `packages`, `discover`, or both.

Each package:

| Key | Type | Required | Description |
| --- | --- | --- | --- |
| `name` | `string` | yes | Package id referenced by `mayImport` |
| `paths` | `string[]` | no* | Globs for files belonging to the package |
| `root` | `string` | no* | Package directory; expands to `[root, root/**]` when `paths` is omitted |
| `mayImport` | `string[]` | yes | Package names this package may depend on |

\*Each package needs `paths` or `root` (when both are set, `paths` wins).

### Discover (workspace layouts)

Use `discover` for npm/pnpm/yarn-style trees without listing every package by hand. Supported root globs end with a single `/*` segment: `packages/*`, `apps/*`, `libs/*`, `services/*`, or nested forms such as `packages/tools/*`.

| Key | Type | Required | Description |
| --- | --- | --- | --- |
| `roots` | `string[]` | yes | Directory globs to expand |
| `nameFrom` | `directory` \| `packageJson` | no | Package id source (default `directory` basename; `packageJson` reads `package.json` `name` when present) |
| `mayImportSelf` | `boolean` | no | When `true` (default), each discovered package may import itself |
| `mayImport` | `string[]` | no | Extra mayImport targets applied to every discovered package |
| `allowAllDiscovered` | `boolean` | no | When `true`, every package from that discover entry may import every other in the same entry |

Explicit `packages` override discover entries on the same `name`. `node_modules` and dot-directories are skipped.

### Example (explicit)

```yaml
package-boundaries:
  severity: error
  options:
    packages:
      - name: app
        root: packages/app
        mayImport:
          - app
          - lib
      - name: lib
        root: packages/lib
        mayImport:
          - lib
```

### Example (discover apps + packages)

```yaml
package-boundaries:
  severity: error
  options:
    checkTransitive: true
    discover:
      - roots:
          - "packages/*"
          - "apps/*"
        nameFrom: packageJson
        mayImportSelf: true
        mayImport:
          - lib
    packages:
      - name: lib
        root: packages/lib
        mayImport:
          - lib
```

---

## `architecture-boundaries`

**Default severity:** `error`

Define allowed dependency directions between repository layers. Uses language-analyzer import resolution for TypeScript/JavaScript.

Relative imports and tsconfig/jsconfig path aliases are matched against layer path globs. TypeScript ESM specifier paths (for example `./foo.js` resolving while the file is `foo.ts`) are normalized so extension-filtered globs like `src/**/*.ts` still apply. Indirect dependencies through barrel re-exports (`export ... from`) are attributed to the importing file. Findings use dependency-path explanations (`direct`, `re-export`, or `transitive`) with hop lists on `Finding.dependencyPath`. Package imports without a resolved path (for example `@nestjs/common` when it is not a path alias) are not attributed to a layer.

### Options

| Key | Type | Required | Description |
| --- | --- | --- | --- |
| `layers` | `array` | yes | Non-empty list of layer definitions |
| `ignoreTypeOnly` | `boolean` | no | When `true` (default), skip type-only imports so type-only cross-layer edges are not violations |
| `checkTransitive` | `boolean` | no | When `true`, BFS the import graph for reachable disallowed layers (default `false`) |

Each layer:

| Key | Type | Required | Description |
| --- | --- | --- | --- |
| `name` | `string` | yes | Layer id referenced by `mayImport` |
| `paths` | `string[]` | yes | Globs for files belonging to the layer |
| `mayImport` | `string[]` | yes | Layer names this layer may depend on (typically including itself) |

### Example

```yaml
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
```

A domain file that imports infrastructure is reported as a violation.

---

## `protected-paths`

**Default severity:** `warning`

Detect modifications (add/modify/rename/delete) under protected globs.

### Options

| Key | Type | Required | Description |
| --- | --- | --- | --- |
| `paths` | `string[]` | yes | Globs for protected files or directories |

### Example

```yaml
protected-paths:
  severity: warning
  options:
    paths:
      - "src/generated/**"
```

---

## `generated-files`

**Default severity:** `error`

Keep generated artifacts consistent with their generator inputs. Complements `protected-paths` (which only guards edits under generated globs): this rule checks change-set coupling and optional deterministic stamps. It never runs generators; refresh outputs and stamps with your own local toolchain.

### Options

| Key | Type | Required | Description |
| --- | --- | --- | --- |
| `groups` | `array` | yes | Non-empty list of input/output groups |

Each group:

| Key | Type | Required | Description |
| --- | --- | --- | --- |
| `inputs` | `string[]` | yes | Globs for generator inputs (schemas, protos, OpenAPI, etc.) |
| `outputs` | `string[]` | yes | Globs for generated outputs |
| `stamp` | `string` | no | Repository-relative stamp file. When set, input changes require this stamp in the change set, and the stamp must match the current inputs+outputs hash |
| `requireOutputsInChangeSet` | `boolean` | no | When `true` (default), an input change requires the stamp (if set) or at least one matching output in the change set |

### Stamp format

Two lines, trailing newline:

```text
axiomlet-generated-stamp 1
<sha256 hex of canonical payload>
```

The payload is sorted lines of `path<TAB>sha256(file bytes)` for every on-disk file matching the group's `inputs` and `outputs` (the stamp path itself is excluded). Use `computeGeneratedStampContents` from the package API when scripting stamp refresh.

### Example

```yaml
generated-files:
  severity: error
  options:
    groups:
      - inputs:
          - "schemas/**/*.json"
        outputs:
          - "src/generated/**"
        stamp: "src/generated/.axiomlet-stamp"
```

Pair with `protected-paths` when you also want a warning on any edit under `src/generated/**` outside an intentional regeneration.

---

## Companion and relationship rules

Several builtins couple a changed path to another path. They stay **separate rules** on purpose (config `version: 1`). Pick by enforcement semantics:

| Rule | What must be true |
| --- | --- |
| `required-files` | Companion path by `mode` (`exists` default, or `changed` / `exists-and-changed`) |
| `required-tests` | Mapped test by per-mapping `mode` (`exists` default); optional legacy `requireInChangeSet` upgrades to `exists-and-changed` |
| `required-migrations` | Default hybrid: companion **exists**; on **add/rename**, also **in change set**. Optional `mode` overrides |
| `changelog-required` | Configured changelog path must be **in the change set** (existence alone is not enough) |
| `documentation-required` | At least one matching docs path must be **in the change set** |
| `api-documentation` | Changed API **sources** require docs in the change set (optional) and each **exported symbol** must be mentioned in matching docs |
| `generated-files` | Generator **inputs** that change require matching **outputs** (or a **stamp**) in the change set; optional stamps must match a deterministic hash of inputs+outputs |

Do not treat these as one shared DSL. Shared pieces are only glob matching and `mapGlobPath` wildcard substitution. A future unify would be additive; it is not required for Patch completeness.

---

## `required-tests`

**Default severity:** `error`

When a changed source file matches a mapping's `source` glob, require a corresponding test companion path. This rule checks **path presence / patch inclusion only**. It does not verify that the test file contains adequate tests.

### Companion modes

Each mapping may set `mode`:

| Mode | Meaning |
| --- | --- |
| `exists` (default) | Test path must exist in the selected Git snapshot |
| `changed` | Test path must appear in the current change set |
| `exists-and-changed` | Both of the above |

Top-level `requireInChangeSet: true` remains supported for backward compatibility and upgrades the effective mode to `exists-and-changed`.

### Options

| Key | Type | Required | Description |
| --- | --- | --- | --- |
| `mappings` | `array` | yes | Non-empty list of `{ source, test, mode? }` glob pairs |
| `requireInChangeSet` | `boolean` | no | When `true`, upgrades effective mode to `exists-and-changed` (backward compatible). Prefer per-mapping `mode`. Default `false`. |

Path mapping rewrites the matched source path into the test path using parallel glob segments (for example `src/**/*.ts` → `tests/**/*.test.ts` maps `src/foo/bar.ts` → `tests/foo/bar.test.ts`).

### Example

```yaml
required-tests:
  severity: error
  options:
    mappings:
      - source: "src/**/*.ts"
        test: "tests/**/*.test.ts"
      - source: "src/api/**/*.ts"
        test: "tests/api/**/*.test.ts"
        mode: exists-and-changed
    # Optional legacy flag (prefer mode above):
    # requireInChangeSet: true
```

---

## `file-scope`

**Default severity:** `error`

Restrict which paths may change.

### Options

Provide at least one of:

| Key | Type | Description |
| --- | --- | --- |
| `allow` | `string[]` | When non-empty, changed paths must match at least one pattern |
| `deny` | `string[]` | When non-empty, matching changed paths are forbidden |

### Example

```yaml
file-scope:
  severity: error
  options:
    allow:
      - "src/**"
      - "tests/**"
    deny:
      - "src/generated/**"
```

---

## `dependency-allowlist`

**Default severity:** `error`

Require every import on matching changed files to match at least one allowed pattern (the inverse of `no-forbidden-imports`).

### Options

| Key | Type | Required | Description |
| --- | --- | --- | --- |
| `allowed` | `string[]` | yes | Non-empty glob patterns matched against import specifiers and resolved paths |
| `paths` | `string[]` | no | When non-empty, only files matching these globs are checked |
| `ignoreTypeOnly` | `boolean` | no | When `true` (default), skip type-only imports |

Literal patterns also match subpaths the same way as `no-forbidden-imports`.

### Example

```yaml
dependency-allowlist:
  severity: error
  options:
    paths:
      - "src/domain/**"
    allowed:
      - "./**"
      - "@app/domain/**"
```

---

## `no-circular-dependencies`

**Default severity:** `error`

Detect cycles among resolved local imports in the analysis graph. Only cycles that touch at least one changed file are reported.

### Options

| Key | Type | Required | Description |
| --- | --- | --- | --- |
| `ignoreTypeOnly` | `boolean` | no | When `true` (default), skip type-only import edges |

### Example

```yaml
no-circular-dependencies:
  severity: error
  options:
    ignoreTypeOnly: true
```

---

## `required-files`

**Default severity:** `error`

When a changed path matches a `when` glob, require companion files under an explicit mode. See [Companion and relationship rules](#companion-and-relationship-rules). Literal `require` entries are used as-is; patterns with `*` / `**` are mapped with the same wildcard substitution as `required-tests`.

This rule checks **path presence / patch inclusion only**. It does not validate companion file contents.

### Companion modes

| Mode | Meaning |
| --- | --- |
| `exists` (default) | Companion must exist in the selected Git snapshot |
| `changed` | Companion must appear in the current change set |
| `exists-and-changed` | Both of the above |

### Options

| Key | Type | Required | Description |
| --- | --- | --- | --- |
| `requirements` | `array` | yes | Non-empty list of `{ when, require, mode?, name? }` entries |

### Example

```yaml
required-files:
  severity: error
  options:
    requirements:
      - when: "packages/*/src/**"
        require:
          - "packages/*/README.md"
      - name: public-api-documentation
        when: "src/public-api/**/*.ts"
        require:
          - "docs/api/**/*.md"
        mode: changed
      - name: database-migrations
        when: "src/database/schema/**/*.ts"
        require:
          - "migrations/**/*.sql"
        mode: exists-and-changed
```

---

## `required-migrations`

**Default severity:** `error`

Migration companion enforcement (intentionally stricter than `required-files` by default; see [Companion and relationship rules](#companion-and-relationship-rules)). By default (no `mode`), companions must exist in the selected snapshot, and when the triggering path is **added** or **renamed**, each resolved companion must also appear in the same change set. Set `mode` to use the standard companion modes (`exists` / `changed` / `exists-and-changed`) instead of that legacy hybrid.

This rule does not validate migration SQL correctness or framework semantics.

### Options

| Key | Type | Required | Description |
| --- | --- | --- | --- |
| `mappings` | `array` | yes | Non-empty list of `{ when, require, mode? }` entries |

### Example

```yaml
required-migrations:
  severity: error
  options:
    mappings:
      - when: "db/migrations/*.up.sql"
        require:
          - "db/migrations/*.down.sql"
          - "docs/migrations/*.md"
      - when: "src/database/schema/**/*.ts"
        require:
          - "migrations/**/*.sql"
        mode: exists-and-changed
```

---

## `changelog-required`

**Default severity:** `error`

When matching paths change, require that a configured changelog file is **included in the change set** (added, modified, or renamed). Existence alone is not enough. This is change-set coupling, not on-disk companion existence; see [Companion and relationship rules](#companion-and-relationship-rules). This rule does not validate changelog formatting or Keep-a-Changelog section structure.

### Options

| Key | Type | Required | Description |
| --- | --- | --- | --- |
| `paths` | `string[]` | no | Changelog paths (default `["CHANGELOG.md"]`) |
| `when` | `string[]` | no | Trigger globs (default `["**"]`) |
| `ignore` | `string[]` | no | Changed paths that do not trigger the requirement |

### Example

```yaml
changelog-required:
  severity: error
  options:
    paths:
      - CHANGELOG.md
    when:
      - "src/**"
      - "packages/**"
    ignore:
      - "**/*.md"
```

---

## `documentation-required`

**Default severity:** `error`

When changed paths match a requirement's `when` globs, require that at least one path matching that requirement's `docs` globs is also in the change set. This is a **path / patch-inclusion** check. It does not verify that documentation accurately describes an API or exported symbol.

### Options

| Key | Type | Required | Description |
| --- | --- | --- | --- |
| `requirements` | `array` | yes | Non-empty list of `{ when, docs }` entries (`when` and `docs` are glob arrays) |

### Example

```yaml
documentation-required:
  severity: error
  options:
    requirements:
      - when:
          - "src/api/**"
        docs:
          - "docs/api/**"
```

Path coupling only. For export-symbol awareness, use `api-documentation`.

---

## `api-documentation`

**Default severity:** `error`

Deepen public API documentation checks beyond path pairing: when configured API source files change, require matching docs in the change set (optional) and require each extracted export symbol to appear as a whole-token mention in those docs. Uses the TypeScript compiler API for TS/JS exports. Does not follow `export * from` (names unknown without a graph walk).

### Options

| Key | Type | Required | Description |
| --- | --- | --- | --- |
| `surfaces` | `array` | yes | Non-empty list of API surface entries |

Each surface:

| Key | Type | Required | Description |
| --- | --- | --- | --- |
| `sources` | `string[]` | yes | Globs for public API source files |
| `docs` | `string[]` | yes | Globs for documentation files that must mention exports |
| `ignore` | `string[]` | no | Export names to skip |
| `ignoreTypeOnly` | `boolean` | no | When `true` (default), skip `export type` / `export interface` symbols |
| `requireDocsInChangeSet` | `boolean` | no | When `true` (default), a source change also requires a matching docs path in the change set |

### Example

```yaml
api-documentation:
  severity: error
  options:
    surfaces:
      - sources:
          - "src/index.ts"
        docs:
          - "docs/api.md"
          - "docs/rules.md"
        ignore:
          - default
```

---

## `env-consistency`

**Default severity:** `error`

Require environment variable names referenced in changed sources to appear in declared catalogs such as `.env.example`. Scans common forms (`process.env`, `import.meta.env`, Python `os.getenv` / `os.environ`, Go `os.Getenv`, GitHub Actions `secrets.*` / `env.*`). Local-first and deterministic; does not read live process environment values.

### Options

| Key | Type | Required | Description |
| --- | --- | --- | --- |
| `declared` | `string[]` | yes | Paths/globs for dotenv-style catalogs (`KEY=value`) |
| `sources` | `string[]` | no | Globs for files scanned when present in the change set. Default covers common JS/TS/Python/Go and GitHub workflow paths |
| `ignore` | `string[]` | no | Key names to skip (for example `NODE_ENV`, `CI`) |

### Example

```yaml
env-consistency:
  severity: error
  options:
    declared:
      - ".env.example"
    sources:
      - "src/**/*.ts"
      - ".github/workflows/**/*.yml"
    ignore:
      - NODE_ENV
      - CI
```

---

## `config-consistency`

**Default severity:** `error`

Keep related project configuration aligned when it appears in the change set.

### Options

| Key | Type | Required | Description |
| --- | --- | --- | --- |
| `groups` | `array` | yes | Non-empty list of consistency groups |

Group `type: sameValue`:

| Key | Type | Required | Description |
| --- | --- | --- | --- |
| `files` | `string[]` | yes | Globs for config files that must share one value |
| `jsonPath` | `string` | yes | Dot path into JSON/YAML (for example `engines.node`) |

When any matching file changes, every on-disk match is compared at `jsonPath`.

Group `type: companions`:

| Key | Type | Required | Description |
| --- | --- | --- | --- |
| `when` | `string[]` | yes | Globs that trigger the requirement |
| `require` | `string[]` | yes | Repository-relative companion paths that must join the change set |

### Example

```yaml
config-consistency:
  severity: error
  options:
    groups:
      - type: sameValue
        files:
          - "package.json"
          - "packages/*/package.json"
        jsonPath: "engines.node"
      - type: companions
        when:
          - "package.json"
          - "packages/*/package.json"
        require:
          - "pnpm-lock.yaml"
```

---

## `commit-message`

**Default severity:** `error`

Enforce commit **subject** policies for commits in the change-set range (`baseRef...HEAD`). Subjects are loaded with read-only `git log`. Without `--base` (default working tree or `--staged`), the rule produces no findings.

Findings use the synthetic path `.git/commit-message` so reporters and config suppressions still apply.

### Options

| Key | Type | Required | Description |
| --- | --- | --- | --- |
| `subjectPattern` | `string` | yes | RegExp source; every subject must match |
| `maxSubjectLength` | `number` | no | Positive integer max subject length |
| `forbidPrefixes` | `string[]` | no | Case-sensitive forbidden subject prefixes |

### Example

```yaml
commit-message:
  severity: error
  options:
    subjectPattern: "^(feat|fix|docs|chore)(\\(.+\\))?: .+"
    maxSubjectLength: 72
    forbidPrefixes:
      - WIP
      - fixup!
```

---

## `ownership`

**Default severity:** `error`

CODEOWNERS-style path coverage for local checks. When `requireCoverage` is true (default), every in-scope changed path must match at least one ownership entry.

### Options

| Key | Type | Required | Description |
| --- | --- | --- | --- |
| `entries` | `array` | yes | Non-empty list of `{ paths, owners }` |
| `include` | `string[]` | no | When non-empty, only these changed paths are checked for coverage |
| `requireCoverage` | `boolean` | no | Default `true`. Set `false` to disable findings while keeping entries configured |

### Example

```yaml
ownership:
  severity: error
  options:
    include:
      - "src/**"
    entries:
      - paths:
          - "src/billing/**"
        owners:
          - "@billing"
      - paths:
          - "src/**"
        owners:
          - "@platform"
```

---

## `naming-conventions`

**Default severity:** `error`

Enforce basename naming for changed files. Each rule uses either a `style` (applied to the basename without extension) or a `regex` (applied to the full basename including extension).

### Options

| Key | Type | Required | Description |
| --- | --- | --- | --- |
| `rules` | `array` | yes | Non-empty list of naming rules |

Each rule:

| Key | Type | Required | Description |
| --- | --- | --- | --- |
| `paths` | `string[]` | yes | Globs for files this rule applies to |
| `style` | `string` | one of style/regex | `kebab-case`, `snake_case`, `camelCase`, or `PascalCase` |
| `regex` | `string` | one of style/regex | JavaScript RegExp source matched against the full basename |

### Example

```yaml
naming-conventions:
  severity: error
  options:
    rules:
      - paths:
          - "src/components/**/*.tsx"
        style: PascalCase
      - paths:
          - "scripts/**/*.py"
        regex: "^[a-z][a-z0-9_]*\\.py$"
```
