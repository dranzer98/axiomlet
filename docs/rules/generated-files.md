# `generated-files`

**Default severity:** `error`

Keep generated artifacts consistent with their generator inputs. Complements `protected-paths` (which only guards edits under generated globs): this rule checks change-set coupling and optional deterministic stamps. It never runs generators; refresh outputs and stamps with your own local toolchain.

### Options

| Key | Type | Required | Description |
| --- | --- | --- | --- |
| `groups` | `array` | yes | Non-empty list of input/output groups |

Each group:

| Key | Type | Required | Description |
| --- | --- | --- | --- |
| `inputs` | `string[]` | yes | Globs for generator inputs (schemas, protos, OpenAPI, etc.) |
| `outputs` | `string[]` | yes | Globs for generated outputs |
| `stamp` | `string` | no | Repository-relative stamp file. When set, input changes require this stamp in the change set, and the stamp must match the inputs+outputs hash in the selected snapshot |
| `requireOutputsInChangeSet` | `boolean` | no | When `true` (default), an input change requires the stamp (if set) or at least one matching output in the change set |

### Stamp format

Two lines, trailing newline:

```text
axiomlet-generated-stamp 1
<sha256 hex of canonical payload>
```

The payload is sorted lines of `path<TAB>sha256(file bytes)` for every file matching the group's `inputs` and `outputs` in the selected Git snapshot (working tree, index, or `HEAD`; the stamp path itself is excluded). Use `computeGeneratedStampContents` from the package API when scripting stamp refresh (pass a `FileContentProvider` when hashing a non-working-tree snapshot).

### Example

```yaml
generated-files:
  severity: error
  options:
    groups:
      - inputs:
          - "schemas/**/*.json"
        outputs:
          - "src/generated/**"
        stamp: "src/generated/.axiomlet-stamp"
```

Pair with `protected-paths` when you also want a warning on any edit under `src/generated/**` outside an intentional regeneration.
