# CI integration

Axiomlet is designed to run in CI the same way it runs locally: install Node, build (or install a published package later), then invoke the CLI against your repository’s Git history.

## GitHub Actions (consumer workflow)

Example job that fails the build on error-severity violations compared to `main`:

```yaml
name: Policy

on:
  pull_request:

jobs:
  axiomlet:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
        with:
          fetch-depth: 0

      - uses: pnpm/action-setup@v4

      - uses: actions/setup-node@v4
        with:
          node-version: 22
          cache: pnpm

      # Until axiomlet is published to npm, install from this repo or a release tarball.
      - name: Install Axiomlet (from source)
        run: |
          git clone --depth 1 https://github.com/dranzer98/axiomlet.git /tmp/axiomlet
          cd /tmp/axiomlet && pnpm install --frozen-lockfile && pnpm run build
          echo "/tmp/axiomlet/dist/cli" >> "$GITHUB_PATH"
          # Or invoke: node /tmp/axiomlet/dist/cli/bin.js

      - name: Install repo dependencies (if needed)
        run: pnpm install --frozen-lockfile
        # only if your check needs local packages; the CLI itself does not execute your app

      - name: Run Axiomlet
        run: node /tmp/axiomlet/dist/cli/bin.js check --base origin/main
```

Simpler variant once a package is published (not yet; see release checklist):

```yaml
- run: npx axiomlet@0.1.0 check --base origin/main
```

## GitHub code scanning (SARIF)

```yaml
- name: Run Axiomlet (SARIF)
  id: axiomlet
  run: node /tmp/axiomlet/dist/cli/bin.js check --base origin/main --format sarif > axiomlet.sarif
  continue-on-error: true

- name: Upload SARIF
  uses: github/codeql-action/upload-sarif@v3
  with:
    sarif_file: axiomlet.sarif
```

`continue-on-error` keeps the upload step reachable when Axiomlet exits `1` on violations. Format field mapping: [reporting.md](./reporting.md).

## Tips

- Use `fetch-depth: 0` (or enough history) so `--base` can resolve the ref.
- Prefer `--base` against the PR target branch for pull requests.
- Use `--format json` for machine-readable artifacts, or `--format sarif` for code scanning upload.
- Warnings do not fail the process unless you treat them that way externally; only **error** findings yield exit code `1`.

## This repository’s CI

Axiomlet’s own GitHub Actions workflow (`.github/workflows/ci.yml`) runs typecheck, lint, format check, tests, build, and a CLI binary smoke (`--version` / `--help`). It does not publish to npm.
