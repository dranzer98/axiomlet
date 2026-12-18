# `dependency-allowlist`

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
