# Axiomlet

**Engineering rules. Enforced deterministically.**

Axiomlet is an open-source, local-first engineering policy checker. Teams define explicit engineering rules; Axiomlet enforces them consistently against code changes—without LLMs, network calls, or automatic source edits.

> **Status:** Milestone 1 (foundation). The CLI entry point, core interfaces, and CI are in place. Policy evaluation, config loading, Git integration, and language analyzers are not implemented yet.

## Principles

- Deterministic results for the same repository state and configuration
- Local-first; no network required for the core engine
- No LLM dependency
- Language-agnostic core with pluggable analyzers
- Explainable findings; read-only analysis

## Requirements

- Node.js 20+
- pnpm 10+

## Install (development)

```bash
pnpm install
pnpm run build
pnpm axiomlet --help
```

After build, the `axiomlet` binary is available at `dist/cli/bin.js` (also wired via `package.json` `bin`).

## CLI (Milestone 1)

| Command | Status |
| --- | --- |
| `axiomlet --help` | Implemented |
| `axiomlet --version` | Implemented |
| `axiomlet init` | Stub (Milestone 5) |
| `axiomlet check` | Stub (Milestones 2–4) |
| `axiomlet check --staged` | Stub (Milestone 2+) |
| `axiomlet check --base <ref>` | Stub (Milestone 2+) |
| `axiomlet rules` | Stub (Milestone 4+) |

Stubs exit with code `2` and print that the feature is not implemented yet. They do not invent policy findings.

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
