# `api-documentation`

**Default severity:** `error`

Deepen public API documentation checks beyond path pairing: when configured API source files change, require matching docs in the change set (optional) and require each extracted export symbol to appear as a whole-token mention in those docs. Uses the TypeScript compiler API for TS/JS exports. Does not follow `export * from` (names unknown without a graph walk).

### Options

| Key | Type | Required | Description |
| --- | --- | --- | --- |
| `surfaces` | `array` | yes | Non-empty list of API surface entries |

Each surface:

| Key | Type | Required | Description |
| --- | --- | --- | --- |
| `sources` | `string[]` | yes | Globs for public API source files |
| `docs` | `string[]` | yes | Globs for documentation files that must mention exports |
| `ignore` | `string[]` | no | Export names to skip |
| `ignoreTypeOnly` | `boolean` | no | When `true` (default), skip `export type` / `export interface` symbols |
| `requireDocsInChangeSet` | `boolean` | no | When `true` (default), a source change also requires a matching docs path in the change set |

### Example

```yaml
api-documentation:
  severity: error
  options:
    surfaces:
      - sources:
          - "src/index.ts"
        docs:
          - "docs/api.md"
          - "docs/rules.md"
        ignore:
          - default
```

---
