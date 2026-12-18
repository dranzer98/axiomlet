# `env-consistency`

**Default severity:** `error`

Require environment variable names referenced in changed sources to appear in declared catalogs such as `.env.example`. Scans common forms (`process.env`, `import.meta.env`, Python `os.getenv` / `os.environ`, Go `os.Getenv`, GitHub Actions `secrets.*` / `env.*`). Local-first and deterministic; does not read live process environment values.

### Options

| Key | Type | Required | Description |
| --- | --- | --- | --- |
| `declared` | `string[]` | yes | Paths/globs for dotenv-style catalogs (`KEY=value`) |
| `sources` | `string[]` | no | Globs for files scanned when present in the change set. Default covers common JS/TS/Python/Go and GitHub workflow paths |
| `ignore` | `string[]` | no | Key names to skip (for example `NODE_ENV`, `CI`) |

### Example

```yaml
env-consistency:
  severity: error
  options:
    declared:
      - ".env.example"
    sources:
      - "src/**/*.ts"
      - ".github/workflows/**/*.yml"
    ignore:
      - NODE_ENV
      - CI
```

---
