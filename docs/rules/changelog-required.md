# `changelog-required`

**Default severity:** `error`

When matching paths change, require that a configured changelog file is **included in the change set** (added, modified, or renamed). Existence alone is not enough. This is change-set coupling, not on-disk companion existence; see [Companion and relationship rules](./companion-modes.md). This rule does not validate changelog formatting or Keep-a-Changelog section structure.

### Options

| Key | Type | Required | Description |
| --- | --- | --- | --- |
| `paths` | `string[]` | no | Changelog paths (default `["CHANGELOG.md"]`) |
| `when` | `string[]` | no | Trigger globs (default `["**"]`) |
| `ignore` | `string[]` | no | Changed paths that do not trigger the requirement |

### Example

```yaml
changelog-required:
  severity: error
  options:
    paths:
      - CHANGELOG.md
    when:
      - "src/**"
      - "packages/**"
    ignore:
      - "**/*.md"
```

---
