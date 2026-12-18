# CI integration

Axiomlet is designed to run in CI the same way it runs locally: install a **pinned** `axiomlet` release, then invoke the CLI against Git history. Evaluation stays deterministic and local-first (no network in the engine).

**Version pin strategy:** pin both the GitHub Action ref (or GitLab image/job) and the npm package version (`0.2.0` today). Prefer release tags over moving branches. Until a tag exists on GitHub, use a commit SHA for the action and `package-spec` / `npx axiomlet@0.2.0` for the CLI.

## GitHub Action

Marketplace listing uses the **repository-root** [`action.yml`](../action.yml). The same manifest is kept under [`action/`](../action/) for path-based pins. Until a release tag that includes root `action.yml` exists, prefer the path pin below (works on `v0.2.0`).

```yaml
- uses: actions/checkout@v4
  with:
    fetch-depth: 0

- uses: actions/setup-node@v4
  with:
    node-version: 22

- uses: dranzer98/axiomlet/action@v0.2.0
  with:
    version: "0.2.0"
    base: origin/main
```

After a Marketplace readiness tag that includes root `action.yml`, you can also pin `uses: dranzer98/axiomlet@vX.Y.Z` (same inputs). Full example with SARIF upload: [`examples/github-workflows/policy.yml`](../examples/github-workflows/policy.yml). Action inputs and outputs: [`action/README.md`](../action/README.md).

### GitHub code scanning (SARIF)

```yaml
- uses: dranzer98/axiomlet/action@v0.2.0
  id: axiomlet
  with:
    version: "0.2.0"
    base: origin/${{ github.base_ref }}
    sarif-file: axiomlet.sarif
    fail-on-findings: "false"

- uses: github/codeql-action/upload-sarif@v3
  with:
    sarif_file: axiomlet.sarif

- if: steps.axiomlet.outputs.exit-code == '1'
  run: exit 1
```

Format field mapping: [reporting.md](./reporting.md).

### Pull-request annotations and job summary

The engine stays local-first: it only prints formats. The workflow posts them.

- `--format annotations` emits GitHub workflow commands so findings show as inline PR annotations.
- `--format markdown` emits Markdown suitable for `$GITHUB_STEP_SUMMARY`.

```yaml
- name: Annotations
  run: npx --yes axiomlet@0.2.0 check --base origin/main --format annotations
  continue-on-error: true

- name: Job summary
  if: always()
  run: npx --yes axiomlet@0.2.0 check --base origin/main --format markdown >> "$GITHUB_STEP_SUMMARY"
```

Full example (annotations, job summary, optional SARIF upload): [`examples/github-workflows/pr-reports.yml`](../examples/github-workflows/pr-reports.yml). Details: [reporting.md](./reporting.md).

### GitHub Marketplace listing

Publishing the action to the Marketplace is a **manual** maintainer step (not done by CI in this repository). Full checklist, preconditions, and "what not to automate": [marketplace.md](./marketplace.md).

Short version:

1. Ensure **root** `action.yml` exists with `name`, `description`, `author`, and `branding` (and stays identical to `action/action.yml`).
2. Tag a **new** release whose tree includes root `action.yml` (existing `v0.2.0` does not; use a tag after that change lands).
3. Create a GitHub Release for that tag.
4. From the release UI, check **Publish this Action to the GitHub Marketplace** (requires maintainer login, Developer Agreement, and 2FA).
5. Document the consumer pin: `uses: dranzer98/axiomlet@vX.Y.Z` (root / Marketplace) or `uses: dranzer98/axiomlet/action@vX.Y.Z` (path), with matching `version: "0.2.0"`.
6. Prefer publishing the npm package `axiomlet@0.2.0` before asking consumers to rely on Marketplace defaults.

Until Marketplace publish completes, consumers can still reference the action from this repository by tag or SHA.

## GitLab CI

Template: [`integrations/gitlab/axiomlet.gitlab-ci.yml`](../integrations/gitlab/axiomlet.gitlab-ci.yml).

Minimal include/copy:

```yaml
include:
  - local: path/to/axiomlet.gitlab-ci.yml   # or copy the job into your project

variables:
  AXIOMLET_VERSION: "0.2.0"
```

The job installs `axiomlet@${AXIOMLET_VERSION}`, fetches the MR target branch when present, runs `axiomlet check --base`, and stores `axiomlet.sarif` as an artifact.

## Hooks

See [hooks.md](./hooks.md) for pre-commit framework hooks, simple Git hooks, and husky.

## Tips

- Use `fetch-depth: 0` (GitHub) or `GIT_DEPTH: 0` (GitLab) so `--base` can resolve refs.
- Prefer `--base` against the PR/MR target branch in CI; use `--staged` in pre-commit hooks.
- Warnings do not fail the process by themselves; only **error** findings yield exit code `1`.
- Exit `2` means configuration, usage, or execution error.

## Manual workflow (without the Action)

```yaml
- run: npx --yes axiomlet@0.2.0 check --base origin/main
```

## This repository's CI

Axiomlet's own GitHub Actions workflow (`.github/workflows/ci.yml`) runs typecheck, lint, format check, tests, build, and a CLI binary smoke (`--version` / `--help`). It does not publish to npm or the Marketplace.
