# CI integration

Axiomlet is designed to run in CI the same way it runs locally: install a **pinned** `axiomlet` release, then invoke the CLI against Git history. Evaluation stays deterministic and local-first (no network in the engine).

**Version pin strategy:** pin both the GitHub Action ref (or GitLab image/job) and the npm package version (`0.4.2` today). Prefer release tags over moving branches. `v0.4.2` is tagged on GitHub and published to npm.

## Guides in this section

| Doc | Topic |
| --- | --- |
| [GitHub Actions](./github-actions.md) | Action pin, SARIF, PR annotations, Marketplace notes |
| [GitLab CI](./gitlab.md) | Include template and variables |

Also: [hooks.md](../hooks.md) for pre-commit / husky.

## Tips

- Use `fetch-depth: 0` (GitHub) or `GIT_DEPTH: 0` (GitLab) so `--base` can resolve refs.
- Prefer `--base` against the PR/MR target branch in CI; use `--staged` in pre-commit hooks.
- GitHub example workflows under [`examples/github-workflows/`](../../examples/github-workflows/) run on `pull_request` only. A `push` to the default branch with `--base origin/<default-branch>` compares the tip to itself, reports 0 files, and exits 0.
- The GitLab template compares merge requests to the target branch and default-branch pipelines to `CI_COMMIT_BEFORE_SHA`. It fails closed when that previous SHA is missing or the default-branch range is empty. See [gitlab.md](./gitlab.md).
- The GitHub Action infers the PR base when `base` is omitted on pull_request events; otherwise it requires an explicit `base` (or `staged`) and will not silently run a working-tree-only check.
- Blocking `--base` checks load `.axiomlet.yml`, in-repo packs, in-repo plugins, and in-repo baselines from the `--base` ref (trusted revision), so a PR cannot weaken the rules that judge it. Analysis and generated-file stamps still use candidate `HEAD`.
- The GitHub Action does not interpolate inputs into shell source. Pass Action inputs through the documented `with:` keys. Extra `args` use POSIX quoting, not shell evaluation. Unparseable extra `args` fail the check step with exit 2.
- Use `--policy-ref HEAD` only when you intentionally want candidate policy (bootstrap or local preview). Use `--config <path>` for an explicit root policy file. On `--staged` and `--base`, an in-repo `--config` path is read from the trusted snapshot. A path outside the repository still reads from disk.
- Fetch the base ref (`fetch-depth: 0`) so `--base` can read both the diff and the trusted policy tree.
- Warnings do not fail the process by themselves; only **error** findings yield exit code `1`.
- Exit `2` means configuration, usage, or execution error.

## Manual workflow (without the Action)

```yaml
- run: npx --yes axiomlet@0.4.2 check --base origin/main
```

## This repository's CI

Axiomlet's own GitHub Actions workflow (`.github/workflows/ci.yml`) runs typecheck, lint, format check, tests, build, and a CLI binary smoke (`--version` / `--help`). A follow-up job packs the local build and runs both composite Action manifests (`./` and `./action`) against a fixture repository, installing that tarball through `package-spec`. The same job also runs a consumer-style Action check: local tarball install, SARIF output, `fail-on-findings: false`, and an assertion that a forbidden import produces exit code 1. That check does not install the published npm package and does not publish to npm or the Marketplace.
