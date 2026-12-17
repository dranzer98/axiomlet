# Contributing to Axiomlet

Thanks for your interest in contributing.

## Development setup

1. Install Node.js 20+ and pnpm 10+.
2. Clone the repository and run `pnpm install`.
3. Run `pnpm run typecheck`, `pnpm run lint`, `pnpm run test`, and `pnpm run build` before opening a PR.

## Guidelines

- Follow the product principles in `CURSOR_PLAN.md` (deterministic, local-first, no LLM in the core engine, language-agnostic core).
- Prefer small, focused changes with tests.
- Do not claim unimplemented functionality works.
- Do not add dependencies without a clear need.
- Keep the core engine independent of TypeScript-specific APIs and CLI details.

## Pull requests

Use the PR template. Describe what changed, how to verify it, and any remaining limitations.
