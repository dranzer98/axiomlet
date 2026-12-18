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

# Path pin (works on existing v0.2.0)
- uses: dranzer98/axiomlet/action@v0.2.0
  with:
    version: "0.2.0"
    base: origin/main

# Root pin (same manifest) after a release tag that includes repository-root action.yml:
# - uses: dranzer98/axiomlet@vX.Y.Z
```

Pin both the action ref (`@v0.2.0` or a commit SHA) and the `version` input so CI stays reproducible.

## SARIF upload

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

Publishing to the GitHub Marketplace is a manual maintainer step and requires repository maintainer credentials. GitHub only auto-lists the **root** `action.yml`. Full checklist: [docs/marketplace.md](../docs/marketplace.md). Short pointer: [docs/ci.md](../docs/ci.md#github-marketplace-listing).
