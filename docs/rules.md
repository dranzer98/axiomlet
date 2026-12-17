# Builtin rules

List installed rules and defaults:

```bash
axiomlet rules
```

All rules are deterministic, read-only, and independently testable. Enable a rule by listing it under `rules` in `.axiomlet.yml`.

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

## `architecture-boundaries`

**Default severity:** `error`

Define allowed dependency directions between repository layers. Uses language-analyzer import resolution for TypeScript/JavaScript.

Relative imports and tsconfig/jsconfig path aliases are matched against layer path globs. TypeScript ESM specifier paths (for example `./foo.js` resolving while the file is `foo.ts`) are normalized so extension-filtered globs like `src/**/*.ts` still apply. Indirect dependencies through barrel re-exports (`export … from`) are attributed to the importing file. Package imports without a resolved path (for example `@nestjs/common` when it is not a path alias) are not attributed to a layer.

### Options

| Key | Type | Required | Description |
| --- | --- | --- | --- |
| `layers` | `array` | yes | Non-empty list of layer definitions |
| `ignoreTypeOnly` | `boolean` | no | When `true` (default), skip type-only imports so type-only cross-layer edges are not violations |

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

## `required-tests`

**Default severity:** `error`

When a changed source file matches a mapping’s `source` glob, require that the corresponding test path exists on disk.

### Options

| Key | Type | Required | Description |
| --- | --- | --- | --- |
| `mappings` | `array` | yes | Non-empty list of `{ source, test }` glob pairs |

Path mapping rewrites the matched source path into the test path using parallel glob segments (for example `src/**/*.ts` → `tests/**/*.test.ts` maps `src/foo/bar.ts` → `tests/foo/bar.test.ts`).

### Example

```yaml
required-tests:
  severity: error
  options:
    mappings:
      - source: "src/**/*.ts"
        test: "tests/**/*.test.ts"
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
