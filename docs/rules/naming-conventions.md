# `naming-conventions`

**Default severity:** `error`

Enforce basename naming for changed files. Each rule uses either a `style` (applied to the basename without extension) or a `regex` (applied to the full basename including extension).

### Options

| Key | Type | Required | Description |
| --- | --- | --- | --- |
| `rules` | `array` | yes | Non-empty list of naming rules |

Each rule:

| Key | Type | Required | Description |
| --- | --- | --- | --- |
| `paths` | `string[]` | yes | Globs for files this rule applies to |
| `style` | `string` | one of style/regex | `kebab-case`, `snake_case`, `camelCase`, or `PascalCase` |
| `regex` | `string` | one of style/regex | JavaScript RegExp source matched against the full basename |

### Example

```yaml
naming-conventions:
  severity: error
  options:
    rules:
      - paths:
          - "src/components/**/*.tsx"
        style: PascalCase
      - paths:
          - "scripts/**/*.py"
        regex: "^[a-z][a-z0-9_]*\\.py$"
```
