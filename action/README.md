# Axiomlet GitHub Action

Composite action that installs a pinned `axiomlet` package and runs `axiomlet check`.

## Usage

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

## Inputs

See [action.yml](./action.yml). Prefer `version` pins from npm. Use `package-spec` only when you must install from GitHub before a release is published.

## Marketplace listing

Publishing to the GitHub Marketplace is a manual maintainer step and requires repository maintainer credentials. Full checklist: [docs/marketplace.md](../docs/marketplace.md). Short pointer: [docs/ci.md](../docs/ci.md#github-marketplace-listing).
