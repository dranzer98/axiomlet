# `config-consistency`

**Default severity:** `error`

Keep related project configuration aligned when it appears in the change set.

### Options

| Key | Type | Required | Description |
| --- | --- | --- | --- |
| `groups` | `array` | yes | Non-empty list of consistency groups |

Group `type: sameValue`:

| Key | Type | Required | Description |
| --- | --- | --- | --- |
| `files` | `string[]` | yes | Globs for config files that must share one value |
| `jsonPath` | `string` | yes | Dot path into JSON/YAML (for example `engines.node`) |

When any matching file changes, every match in the selected Git snapshot is compared at `jsonPath`.

Group `type: companions`:

| Key | Type | Required | Description |
| --- | --- | --- | --- |
| `when` | `string[]` | yes | Globs that trigger the requirement |
| `require` | `string[]` | yes | Repository-relative companion paths that must join the change set |

### Example

```yaml
config-consistency:
  severity: error
  options:
    groups:
      - type: sameValue
        files:
          - "package.json"
          - "packages/*/package.json"
        jsonPath: "engines.node"
      - type: companions
        when:
          - "package.json"
          - "packages/*/package.json"
        require:
          - "pnpm-lock.yaml"
```

---
