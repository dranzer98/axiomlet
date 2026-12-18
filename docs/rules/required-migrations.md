# `required-migrations`

**Default severity:** `error`

Migration companion enforcement (intentionally stricter than `required-files` by default; see [Companion and relationship rules](./companion-modes.md)). By default (no `mode`), companions must exist in the selected snapshot, and when the triggering path is **added** or **renamed**, each resolved companion must also appear in the same change set. Set `mode` to use the standard companion modes (`exists` / `changed` / `exists-and-changed`) instead of that legacy hybrid.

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
