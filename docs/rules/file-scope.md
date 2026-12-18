# `file-scope`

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
