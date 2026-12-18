# Builtin rules

List installed rules and defaults:

```bash
axiomlet rules
```

All rules are deterministic, read-only, and independently testable. Enable a rule by listing it under `rules` in `.axiomlet.yml`.

Findings carry an optional `suggestion` remediation string. Builtin rules set short remediations where useful; human and SARIF reporters always print remediation text (rule suggestion or a stable default). See [reporting.md](./reporting.md).

Shared companion semantics: [rules/companion-modes.md](./rules/companion-modes.md).

## Catalog

| Rule |
| --- |
| [`api-documentation`](./rules/api-documentation.md) |
| [`architecture-boundaries`](./rules/architecture-boundaries.md) |
| [`changelog-required`](./rules/changelog-required.md) |
| [`commit-message`](./rules/commit-message.md) |
| [`config-consistency`](./rules/config-consistency.md) |
| [`dependency-allowlist`](./rules/dependency-allowlist.md) |
| [`documentation-required`](./rules/documentation-required.md) |
| [`env-consistency`](./rules/env-consistency.md) |
| [`file-scope`](./rules/file-scope.md) |
| [`generated-files`](./rules/generated-files.md) |
| [`naming-conventions`](./rules/naming-conventions.md) |
| [`no-circular-dependencies`](./rules/no-circular-dependencies.md) |
| [`no-forbidden-imports`](./rules/no-forbidden-imports.md) |
| [`ownership`](./rules/ownership.md) |
| [`package-boundaries`](./rules/package-boundaries.md) |
| [`protected-paths`](./rules/protected-paths.md) |
| [`required-files`](./rules/required-files.md) |
| [`required-migrations`](./rules/required-migrations.md) |
| [`required-tests`](./rules/required-tests.md) |

Each page covers triggers, options, examples, and known limitations for that rule.
