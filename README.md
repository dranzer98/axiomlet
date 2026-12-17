# Axiomlet

**Engineering rules. Enforced deterministically.**

Axiomlet is an open-source, local-first engineering policy checker. Your team writes explicit rules in `.axiomlet.yml`; Axiomlet evaluates them against Git changes and reports clear, structured findings, without LLMs, network calls, or automatic source edits.

It complements ESLint, Semgrep, and your test suite. It does not replace them.

> **Status:** MVP complete (Milestones 1-6). Ready for an initial `0.1.0` release candidate. **Not published to npm yet** - install from source until a release is cut.

## Quick start

**Requirements:** Node.js 20+, pnpm 10+, Git on `PATH`.

```bash
git clone https://github.com/dranzer98/axiomlet.git
cd axiomlet
pnpm install
pnpm run build

# Try the CLI
pnpm axiomlet --help
pnpm axiomlet init          # in a Git repository
pnpm axiomlet check         # or: node dist/cli/bin.js check
pnpm axiomlet rules
```

Point the built binary at another repo:

```bash
node /path/to/axiomlet/dist/cli/bin.js check --base main
```

See a worked example under [`examples/basic-project/`](./examples/basic-project/).

## What you can enforce today

| Rule | Purpose |
| --- | --- |
| `no-forbidden-imports` | Block prohibited import specifiers/paths |
| `architecture-boundaries` | Enforce allowed layer dependency directions |
| `protected-paths` | Flag changes under protected globs |
| `required-tests` | Require mapped tests when sources change |
| `file-scope` | Restrict which paths may change (`allow` / `deny`) |

Analyzers ship for **TypeScript** and **JavaScript** (including TSX/JSX). Path-based rules apply to any changed file.

## Configuration (minimal)

```yaml
version: 1

rules:
  no-forbidden-imports:
    severity: error
    options:
      forbidden:
        - lodash

  protected-paths:
    severity: warning
    options:
      paths:
        - "src/generated/**"
```

Full schema and rule options: [docs/configuration.md](./docs/configuration.md), [docs/rules.md](./docs/rules.md).

## CLI

| Command | Description |
| --- | --- |
| `axiomlet init` | Scaffold `.axiomlet.yml` (`--force` to overwrite) |
| `axiomlet check` | Evaluate policies against Git changes |
| `axiomlet check --staged` | Staged changes only |
| `axiomlet check --base <ref>` | Diff against a Git ref |
| `axiomlet check --format json` | Machine-readable output |
| `axiomlet check --severity warning` | Minimum severity to report |
| `axiomlet rules` | List builtin rules |

Exit codes for `check`: `0` no error findings, `1` error-severity violations, `2` config/usage/execution error. Details: [docs/cli.md](./docs/cli.md).

## Documentation

| Doc | Topic |
| --- | --- |
| [docs/concepts.md](./docs/concepts.md) | What / why / how a check works |
| [docs/configuration.md](./docs/configuration.md) | `.axiomlet.yml` schema |
| [docs/rules.md](./docs/rules.md) | Builtin rules and options |
| [docs/supported-languages.md](./docs/supported-languages.md) | Language support |
| [docs/cli.md](./docs/cli.md) | Commands and flags |
| [docs/ci.md](./docs/ci.md) | GitHub Actions integration |
| [CONTRIBUTING.md](./CONTRIBUTING.md) | Development and PRs |

## Development scripts

```bash
pnpm run typecheck
pnpm run lint
pnpm run format:check
pnpm run test
pnpm run build
```

## Versioning

Axiomlet follows [semantic versioning](https://semver.org/). The current package version is `0.1.0`. Pre-`1.0.0` releases may include breaking CLI/config changes in minor bumps; those will be called out in release notes.

## License

[MIT](./LICENSE)
