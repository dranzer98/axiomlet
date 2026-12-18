# `no-circular-dependencies`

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
