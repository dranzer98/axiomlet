# `required-files`

**Default severity:** `error`

When a changed path matches a `when` glob, require companion files under an explicit mode. See [Companion and relationship rules](./companion-modes.md). Literal `require` entries are used as-is; patterns with `*` / `**` are mapped with the same wildcard substitution as `required-tests`.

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
