# Axiomlet

**Engineering rules. Enforced deterministically.**

Axiomlet is an open-source, local-first engineering policy checker. Teams define explicit engineering rules; Axiomlet enforces them consistently against code changes—without LLMs, network calls, or automatic source edits.

> **Status:** Milestone 5 (reporting and usability). The CLI scaffolds config with `init`, evaluates the five builtin policy rules, and reports findings as human terminal output or JSON with optional severity filtering.

## Principles

- Deterministic results for the same repository state and configuration
- Local-first; no network required for the core engine
- No LLM dependency
- Language-agnostic core with pluggable analyzers
- Explainable findings; read-only analysis

## Requirements

- Node.js 20+
- pnpm 10+
- Git (on `PATH`) for change detection

## Install (development)

```bash
pnpm install
pnpm run build
pnpm axiomlet --help
```

After build, the `axiomlet` binary is available at `dist/cli/bin.js` (also wired via `package.json` `bin`).

## CLI

| Command | Status |
| --- | --- |
| `axiomlet --help` | Implemented |
| `axiomlet --version` | Implemented |
| `axiomlet init` | Scaffolds starter `.axiomlet.yml` (`--force` to overwrite) |
| `axiomlet check` | Config + Git + analysis + policy evaluation |
| `axiomlet check --staged` | Staged change detection |
| `axiomlet check --base <ref>` | Base-ref change detection |
| `axiomlet check --format human\|json` | Terminal (default) or JSON reporter |
| `axiomlet check --severity <level>` | Minimum severity to report (`error`\|`warning`\|`info`) |
| `axiomlet rules` | Lists builtin rules |

`check` exit codes: `0` no error findings (after severity filter), `1` error-severity violations, `2` configuration/execution errors. Warnings alone do not fail the process.

## Builtin rules

- `no-forbidden-imports` — block prohibited import specifiers/paths
- `architecture-boundaries` — enforce allowed layer dependency directions
- `protected-paths` — flag changes under protected globs
- `required-tests` — require mapped tests when sources change
- `file-scope` — restrict which paths may change (`allow` / `deny` policies)

## Configuration

Place `.axiomlet.yml` at the repository root:

```yaml
version: 1

rules:
  no-forbidden-imports:
    severity: error
    options:
      forbidden:
        - "@app/infrastructure/*"

  architecture-boundaries:
    severity: error
    options:
      layers:
        - name: domain
          paths:
            - "src/domain/**"
          mayImport:
            - domain
        - name: application
          paths:
            - "src/application/**"
          mayImport:
            - domain
            - application

  protected-paths:
    severity: warning
    options:
      paths:
        - "src/generated/**"

  required-tests:
    severity: error
    options:
      mappings:
        - source: "src/**/*.ts"
          test: "tests/**/*.test.ts"

  file-scope:
    severity: error
    options:
      allow:
        - "src/**"
        - "tests/**"
      deny:
        - "src/generated/**"
```

## Scripts

```bash
pnpm run typecheck
pnpm run lint
pnpm run format:check
pnpm run test
pnpm run build
```

## Roadmap

See [CURSOR_PLAN.md](./CURSOR_PLAN.md) for architecture, MVP rules, and milestones.

## License

[MIT](./LICENSE)
