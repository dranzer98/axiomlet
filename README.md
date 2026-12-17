# Axiomlet

**Engineering rules. Enforced deterministically.**

Axiomlet is an open-source, local-first engineering policy checker. Teams define explicit engineering rules; Axiomlet enforces them consistently against code changes—without LLMs, network calls, or automatic source edits.

> **Status:** Milestone 3 (language analysis). The CLI loads `.axiomlet.yml`, detects changed files, and analyzes TypeScript/JavaScript imports. Policy evaluation and reporters are not implemented yet.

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
| `axiomlet init` | Stub (Milestone 5) |
| `axiomlet check` | Config + Git + TS/JS analysis (policy evaluation: Milestone 4) |
| `axiomlet check --staged` | Staged change detection |
| `axiomlet check --base <ref>` | Base-ref change detection |
| `axiomlet rules` | Stub (Milestone 4+) |

`check` loads `.axiomlet.yml`, resolves a change set, analyzes changed `.ts`/`.tsx`/`.js`/`.jsx` files for imports, prints a short summary, then exits `2` because policy rules are not implemented yet. It does not invent policy findings.

## Configuration

Place `.axiomlet.yml` at the repository root:

```yaml
version: 1

rules:
  protected-paths:
    severity: warning
    options:
      paths:
        - "src/generated/**"
```

See [CURSOR_PLAN.md](./CURSOR_PLAN.md) §8 for the full example schema. Rule evaluation arrives in Milestone 4.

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
