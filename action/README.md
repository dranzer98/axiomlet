# Axiomlet GitHub Action

Composite action that installs a pinned `axiomlet` package and runs `axiomlet check`.

The Marketplace-listed metadata lives at the repository root [`action.yml`](../action.yml). This directory keeps an identical copy so path pins (`dranzer98/axiomlet/action@...`) keep working.

## Usage

```yaml
- uses: actions/checkout@v4
  with:
    fetch-depth: 0

- uses: actions/setup-node@v4
  with:
    node-version: 22

# Root / Marketplace pin (PR jobs can omit base; the Action infers it)
- uses: dranzer98/axiomlet@v1.0.0
  with:
    version: "1.0.0"

# Path pin (explicit base is still recommended for push jobs)
- uses: dranzer98/axiomlet/action@v1.0.0
  with:
    version: "1.0.0"
    base: origin/main
```

Pin both the action ref (`@v1.0.0` or a commit SHA) and the `version` input so CI stays reproducible.

Inputs are passed to bash through environment variables. Extra `args` are parsed with POSIX quoting and are not evaluated as shell source. Unparseable extra `args` fail the check step with exit 2.

### Change selection (`base` / `staged`)

- `staged: true` runs `axiomlet check --staged`.
- An explicit `base` runs `axiomlet check --base <ref>`. Policy is loaded from that trusted ref.
- Optional `policy-ref` passes `--policy-ref` (use `HEAD` only to preview candidate policy). Optional `config` passes `--config` for an explicit trusted root policy file.
- When both are omitted, the Action infers the PR base from `GITHUB_BASE_REF` or `GITHUB_EVENT_PATH` (`pull_request.base.ref`) and passes `origin/<ref>`.
- If a base cannot be inferred (for example a `push` job with no `base` input), the Action **fails** with a clear error. It does not fall back to a working-tree-only check, because a clean CI checkout can pass with zero findings without evaluating the PR diff.

Prefer an explicit `base` on non-PR workflows. Do not pass `origin/<default-branch>` on a `push` to that same branch: after the tip moves, the range is empty and the check can pass with 0 files. Example workflows: [`examples/github-workflows/`](../examples/github-workflows/). Keep `fetch-depth: 0` so the inferred or explicit ref resolves.

## SARIF upload

```yaml
- uses: dranzer98/axiomlet/action@v1.0.0
  id: axiomlet
  with:
    version: "1.0.0"
    base: origin/${{ github.base_ref }}
    sarif-file: axiomlet.sarif
    fail-on-findings: "false"

- uses: github/codeql-action/upload-sarif@v3
  with:
    sarif_file: axiomlet.sarif

- name: Fail on policy violations
  if: steps.axiomlet.outputs.exit-code == '1'
  run: exit 1
```

## Annotations and job summary

Pass `format: annotations` so findings appear as inline PR annotations. For a job summary, either:

- run a second CLI step that appends `--format markdown` to `$GITHUB_STEP_SUMMARY`, or
- set `format: markdown` and redirect that Action step's stdout to the summary file in your workflow.

Example workflow: [`examples/github-workflows/pr-reports.yml`](../examples/github-workflows/pr-reports.yml). Format details: [docs/reporting.md](../docs/reporting.md).

## Inputs

See [action.yml](./action.yml) (same as root). Prefer `version` pins from npm. Use `package-spec` only when you must install from GitHub before a release is published.

## Marketplace listing

Publishing to the GitHub Marketplace is a manual maintainer step and requires repository maintainer credentials. GitHub only auto-lists the **root** `action.yml`. Full checklist: [docs/marketplace.md](../docs/marketplace.md). Short pointer: [docs/marketplace.md](../docs/marketplace.md).
