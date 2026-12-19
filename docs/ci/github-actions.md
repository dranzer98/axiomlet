# GitHub Actions

Marketplace listing uses the **repository-root** [`action.yml`](../../action.yml). The same manifest is kept under [`action/`](../../action/) for path-based pins. Until a release tag that includes root `action.yml` exists, prefer the path pin below (works on `v0.3.1`; root pin `uses: dranzer98/axiomlet@v0.3.1` also available).

```yaml
- uses: actions/checkout@v4
  with:
    fetch-depth: 0

- uses: actions/setup-node@v4
  with:
    node-version: 22

- uses: dranzer98/axiomlet/action@v0.3.1
  with:
    version: "0.3.1"
    base: origin/main
```

On `pull_request` / `pull_request_target` jobs you may omit `base`; the Action infers `origin/<pr-base>` from `GITHUB_BASE_REF` or `GITHUB_EVENT_PATH`. If inference is not possible, the Action fails instead of running a working-tree-only check (a clean checkout can otherwise pass with zero findings). Pass an explicit `base` on `push` and other non-PR events.

`--base` loads `.axiomlet.yml` from the trusted base ref. Pass `policy-ref: HEAD` only when a job must evaluate candidate policy (for example a bootstrap PR that introduces the config file).

Do not run a `push` job to the default branch with `base: origin/<default-branch>` (or `origin/${{ github.event.repository.default_branch }}`). After the push, `HEAD` is that branch tip, `main...HEAD` is empty, and `axiomlet check` reports 0 changed files and exits 0. The shipped example workflows are `pull_request`-only for this reason. If you need a default-branch push check, compare against a previous SHA such as `${{ github.event.before }}`, and fail or skip when that ref is missing or the range is empty. Do not treat a 0-file default-branch comparison as a passing policy check.

After a Marketplace readiness tag that includes root `action.yml`, you can also pin `uses: dranzer98/axiomlet@vX.Y.Z` (same inputs). Full example with SARIF upload: [`examples/github-workflows/policy.yml`](../../examples/github-workflows/policy.yml). Action inputs and outputs: [`action/README.md`](../../action/README.md). For a pull-request-only companion demo, see [`examples/pilot-demo/.github/workflows/policy.yml`](../../examples/pilot-demo/.github/workflows/policy.yml).

## GitHub code scanning (SARIF)

```yaml
- uses: dranzer98/axiomlet/action@v0.3.1
  id: axiomlet
  with:
    version: "0.3.1"
    base: origin/${{ github.base_ref }}
    sarif-file: axiomlet.sarif
    fail-on-findings: "false"

- uses: github/codeql-action/upload-sarif@v3
  with:
    sarif_file: axiomlet.sarif

- if: steps.axiomlet.outputs.exit-code == '1'
  run: exit 1
```

Format field mapping: [reporting.md](../reporting.md).

## Pull-request annotations and job summary

The engine stays local-first: it only prints formats. The workflow posts them.

- `--format annotations` emits GitHub workflow commands so findings show as inline PR annotations.
- `--format markdown` emits Markdown suitable for `$GITHUB_STEP_SUMMARY`.

```yaml
- name: Annotations
  run: npx --yes axiomlet@0.3.1 check --base origin/main --format annotations
  continue-on-error: true

- name: Job summary
  if: always()
  run: npx --yes axiomlet@0.3.1 check --base origin/main --format markdown >> "$GITHUB_STEP_SUMMARY"
```

Full example (annotations, job summary, optional SARIF upload): [`examples/github-workflows/pr-reports.yml`](../../examples/github-workflows/pr-reports.yml). Details: [reporting.md](../reporting.md).

## GitHub Marketplace listing

Publishing the action to the Marketplace is a **manual** maintainer step (not done by CI in this repository). Full checklist: [marketplace.md](../marketplace.md).

Until Marketplace publish completes, consumers can still reference the action from this repository by tag or SHA.
