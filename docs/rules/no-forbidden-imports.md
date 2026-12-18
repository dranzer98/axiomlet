# `no-forbidden-imports`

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
