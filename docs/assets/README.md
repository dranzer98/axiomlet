# Assets

## Brand

PNG lockup, symbol, and avatar/favicon sizes live under [brand/](./brand/). See [brand/README.md](./brand/README.md).

## Visual docs (screenshots and diagrams)

Genuine captures from the built CLI (`node dist/cli/bin.js`, displayed as `axiomlet`) against a small temp sample repo. PNGs are rendered from real stdout (not mocked text).

| File | Alt text |
| --- | --- |
| [check-fail-missing-companion.png](./check-fail-missing-companion.png) | Terminal screenshot of `axiomlet check --staged` failing because a changed source file is missing its required test companion |
| [check-pass-clean.png](./check-pass-clean.png) | Terminal screenshot of `axiomlet check --staged` succeeding with no policy violations |
| [pilot-demo-fail-source-only.png](./pilot-demo-fail-source-only.png) | Terminal screenshot of `axiomlet check --base main` failing because `examples/pilot-demo` added `src/domain/invite.ts` without `tests/domain/invite.test.ts` |
| [pilot-demo-pass-companions.png](./pilot-demo-pass-companions.png) | Terminal screenshot of `axiomlet check --base main` succeeding after the pilot demo added a source file and its required companions |
| [architecture-pipeline.svg](./architecture-pipeline.svg) | Diagram of the Axiomlet check pipeline: Git changes to content providers to analyzers to rules to reporters |

Matching text transcripts (for reviewable diffs):

| File | Alt text |
| --- | --- |
| [check-fail-missing-companion.txt](./check-fail-missing-companion.txt) | Plain-text transcript of the missing-companion failure screenshot |
| [check-pass-clean.txt](./check-pass-clean.txt) | Plain-text transcript of the clean-check success screenshot |
| [pilot-demo-fail-source-only.txt](./pilot-demo-fail-source-only.txt) | Plain-text transcript of the pilot-demo missing-companion failure screenshot |
| [pilot-demo-pass-companions.txt](./pilot-demo-pass-companions.txt) | Plain-text transcript of the pilot-demo passing companions screenshot |

## Earlier CLI text captures

| File | Description (alt text) |
| --- | --- |
| [check-fail.txt](./check-fail.txt) | Terminal output of `axiomlet check --staged` failing on an architecture-boundaries finding |
| [check-pass.txt](./check-pass.txt) | Terminal output of `axiomlet check --staged` with no policy violations |
| [architecture.txt](./architecture.txt) | Terminal output of `axiomlet architecture` for a domain to infrastructure import edge |
| [cli-help-rules.txt](./cli-help-rules.txt) | Terminal output of `axiomlet --version` and `axiomlet rules` |
