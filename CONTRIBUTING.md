# Contributing to Axiomlet

Thanks for your interest in contributing.

## Development setup

1. Install **Node.js 20+** and **pnpm 10+** (see `packageManager` in `package.json`).
2. Clone the repository and run `pnpm install`.
3. Before opening a PR, run:

```bash
pnpm run typecheck
pnpm run lint
pnpm run format:check
pnpm run test
pnpm run build
node dist/cli/bin.js --version
node dist/cli/bin.js --help
```

## Guidelines

- Follow the product principles: deterministic, local-first, no LLM in the core engine, language-agnostic core, read-only analysis.
- Prefer small, focused changes with tests. Every new rule or analyzer needs fixtures and tests.
- Do not claim unimplemented functionality works (especially in README/docs). Prefer precise language about patch completeness versus whole-tree linting.
- Do not add dependencies without a clear need.
- Keep the core engine independent of TypeScript-specific APIs and CLI details.
- Never execute repository source code during analysis; never modify user source files.
- Prefer ASCII punctuation in repo copy (no em dashes).

## Docs and examples

User-facing docs live under `docs/`:

| Path | Role |
| --- | --- |
| `docs/index.md` | Landing / task navigation |
| `docs/getting-started.md` | Learning path |
| `docs/concepts.md`, `docs/architecture.md` | Product and engine concepts |
| `docs/rules/*.md` | Per-rule reference |
| `docs/ci/` | CI integrations |
| `docs/assets/` | Genuine CLI captures (with alt text in Markdown) |

Update the matching page when behavior or CLI flags change. Do not leave empty stub pages. The demos under `examples/pilot-demo/` and `examples/basic-project/` should stay runnable with the built CLI; keep each `.axiomlet.yml` honest.

## Adding a rule or analyzer

1. Implement under `src/rules/` or `src/analyzers/<language>/` with validation and tests.
2. Register in the appropriate registry.
3. Document in `docs/rules/<id>.md` or `docs/supported-languages.md`.
4. Keep claims limited to what tests cover.

## Versioning

We use semantic versioning (`MAJOR.MINOR.PATCH`) via the `version` field in `package.json`. Do not publish to npm unless maintainers explicitly approve a release after the release checklist passes.

## Pull requests

Use the PR template. Describe what changed, how to verify it, and any remaining limitations. Link related issues when applicable.

## Code of conduct

Be respectful. See [CODE_OF_CONDUCT.md](./CODE_OF_CONDUCT.md).
