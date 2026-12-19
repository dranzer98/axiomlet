# Git hooks

Axiomlet stays local-first: hooks only invoke the CLI against your repository Git state. No network is required at evaluation time (installing the package still uses your package manager).

Pin a release (`axiomlet@1.0.0`) in CI and local tooling so everyone runs the same checker.

## pre-commit framework

This repository exports hooks via [`.pre-commit-hooks.yaml`](../.pre-commit-hooks.yaml).

In a consuming repo `.pre-commit-config.yaml`:

```yaml
repos:
  - repo: https://github.com/dranzer98/axiomlet
    rev: v1.0.0
    hooks:
      - id: axiomlet
      # Optional push-time check:
      # - id: axiomlet-pre-push
```

Then:

```bash
pre-commit install
pre-commit install --hook-type pre-push   # only if you enabled axiomlet-pre-push
```

| Hook id | Default stage | Command |
| --- | --- | --- |
| `axiomlet` | pre-commit | `axiomlet check --staged` |
| `axiomlet-pre-push` | pre-push | `axiomlet check` |

Update `rev` and `additional_dependencies` pins together when you upgrade.

## Simple Git hooks

Shell scripts under [`integrations/git-hooks/`](../integrations/git-hooks/):

```bash
# from your repository root (after installing axiomlet on PATH)
cp /path/to/axiomlet/integrations/git-hooks/pre-commit .git/hooks/pre-commit
cp /path/to/axiomlet/integrations/git-hooks/pre-push .git/hooks/pre-push
chmod +x .git/hooks/pre-commit .git/hooks/pre-push
```

## husky

With husky in a Node repo:

```bash
pnpm add -D axiomlet@1.0.0 husky
pnpm exec husky init
```

`.husky/pre-commit`:

```bash
#!/usr/bin/env sh
pnpm exec axiomlet check --staged
```

`.husky/pre-push`:

```bash
#!/usr/bin/env sh
pnpm exec axiomlet check
```

Keep the same version pin as CI (`package.json` / lockfile).

## Tips

- Prefer `--staged` on pre-commit so only the index is checked.
- Use `--base <ref>` in CI, not in local commit hooks.
- Exit codes match the CLI: `0` clean, `1` error findings, `2` config/usage/execution error.
