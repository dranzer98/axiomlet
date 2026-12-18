# `protected-paths`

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
