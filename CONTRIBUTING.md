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

- Follow the product principles in `CURSOR_PLAN.md`: deterministic, local-first, no LLM in the core engine, language-agnostic core.
- Prefer small, focused changes with tests. Every new rule or analyzer needs fixtures and tests.
- Do not claim unimplemented functionality works (especially in README/docs).
- Do not add dependencies without a clear need.
- Keep the core engine independent of TypeScript-specific APIs and CLI details.
- Never execute repository source code during analysis; never modify user source files.

## Docs and examples

- User-facing docs live in `docs/`. Update them when behavior or CLI flags change.
- The demo under `examples/basic-project/` should stay runnable with the built CLI; keep its `.axiomlet.yml` honest.

## Versioning

We use semantic versioning (`MAJOR.MINOR.PATCH`) via the `version` field in `package.json`. Do not publish to npm unless maintainers explicitly approve a release after the release checklist passes.

## Pull requests

Use the PR template. Describe what changed, how to verify it, and any remaining limitations. Link related issues when applicable.

## Code of conduct

Be respectful. See [CODE_OF_CONDUCT.md](./CODE_OF_CONDUCT.md).
