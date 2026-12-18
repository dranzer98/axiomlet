# `documentation-required`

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
