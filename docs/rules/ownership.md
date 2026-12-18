# `ownership`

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
