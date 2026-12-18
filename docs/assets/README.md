# Assets

## Brand

Logo SVGs (Concept B, patch-in-A) live under [brand/](./brand/). See [brand/README.md](./brand/README.md).

## CLI assets

Genuine captures from the current built CLI (`node dist/cli/bin.js`, displayed as `axiomlet`). Regenerated during the stabilization/docs milestone.

| File | Description (alt text) |
| --- | --- |
| [check-fail.txt](./check-fail.txt) | Terminal output of `axiomlet check --staged` failing on an architecture-boundaries finding |
| [check-pass.txt](./check-pass.txt) | Terminal output of `axiomlet check --staged` with no policy violations |
| [architecture.txt](./architecture.txt) | Terminal output of `axiomlet architecture` for a domain→infrastructure import edge |
| [cli-help-rules.txt](./cli-help-rules.txt) | Terminal output of `axiomlet --version` and `axiomlet rules` |

These are text captures (not screenshots) so they stay accurate and reviewable in diffs. Use them from getting-started and README with the alt text above.
