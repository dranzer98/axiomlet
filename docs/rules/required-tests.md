# `required-tests`

**Default severity:** `error`

When a changed source file matches a mapping's `source` glob, require a corresponding test companion path. This rule checks **path presence / patch inclusion only**. It does not verify that the test file contains adequate tests.

### Companion modes

Each mapping may set `mode`:

| Mode | Meaning |
| --- | --- |
| `exists` (default) | Test path must exist in the selected Git snapshot |
| `changed` | Test path must appear in the current change set |
| `exists-and-changed` | Both of the above |

Top-level `requireInChangeSet: true` remains supported for backward compatibility. It upgrades default `exists` to `exists-and-changed`; explicit `changed` is left unchanged.

### Options

| Key | Type | Required | Description |
| --- | --- | --- | --- |
| `mappings` | `array` | yes | Non-empty list of `{ source, test, mode? }` glob pairs |
| `requireInChangeSet` | `boolean` | no | When `true`, upgrades default `exists` to `exists-and-changed` (backward compatible). Explicit `changed` is unchanged. Prefer per-mapping `mode`. Default `false`. |

Path mapping rewrites the matched source path into the test path using parallel glob segments (for example `src/**/*.ts` → `tests/**/*.test.ts` maps `src/foo/bar.ts` → `tests/foo/bar.test.ts`).

### Example

```yaml
required-tests:
  severity: error
  options:
    mappings:
      - source: "src/**/*.ts"
        test: "tests/**/*.test.ts"
      - source: "src/api/**/*.ts"
        test: "tests/api/**/*.test.ts"
        mode: exists-and-changed
    # Optional legacy flag (prefer mode above):
    # requireInChangeSet: true
```

---
