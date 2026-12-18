# Axiomlet

**Engineering rules. Enforced deterministically.**

Axiomlet is an open-source, local-first engineering policy checker. Your team writes explicit rules in `.axiomlet.yml`; Axiomlet evaluates them against Git changes and reports clear, structured findings, without LLMs, network calls, or automatic source edits.

It complements ESLint, Semgrep, and your test suite. It does not replace them.

> **Status:** `0.2.0` on npm. Patch completeness (redirected v0.2) is satisfied on this release; pin in CI. See [CHANGELOG.md](./CHANGELOG.md) and [docs/compatibility.md](./docs/compatibility.md).

## Install

**Requirements:** Node.js 20+, Git on `PATH`.

```bash
# One-off
npx axiomlet --help

# Or add as a dev dependency
npm install -D axiomlet
# pnpm add -D axiomlet
```

In a Git repository:

```bash
npx axiomlet init
npx axiomlet check
npx axiomlet rules
```

## Demonstration

Here is a short, realistic loop: scaffold a policy, introduce a layering violation, and let Axiomlet fail the change set.

```bash
# 1) New git repo with a tiny layered layout
mkdir demo && cd demo
git init
mkdir -p src/domain src/infrastructure
echo 'export const id = 1' > src/domain/user.ts
echo 'export const connect = () => {}' > src/infrastructure/db.ts
git add -A && git commit -m "base"

# 2) Scaffold policy (edit layers to match your tree)
npx axiomlet init
```

Point architecture at your folders (excerpt):

```yaml
version: 1
rules:
  architecture-boundaries:
    severity: error
    options:
      layers:
        - name: domain
          paths: ["src/domain/**"]
          mayImport: [domain]
        - name: infrastructure
          paths: ["src/infrastructure/**"]
          mayImport: [domain, infrastructure]
  protected-paths:
    severity: warning
    options:
      paths: ["src/generated/**"]
```

```bash
# 3) Introduce a domain → infrastructure import (should fail)
cat > src/domain/leak.ts <<'EOF'
import { connect } from "../infrastructure/db.js";
export const bad = connect;
EOF
git add src/domain/leak.ts

npx axiomlet check --staged
```

Expected terminal output (abridged):

```text
Loaded config: .axiomlet.yml (2 rules enabled)
Changed files (staged): 1
  added=1 modified=0 deleted=0 renamed=0
Language analysis: 2 file(s) analyzed

error architecture-boundaries src/domain/leak.ts Layer "domain" must not import layer "infrastructure" (via "../infrastructure/db.js").
  remediation: Allow "infrastructure" in architecture-boundaries layer "domain".mayImport, or remove the dependency.

Summary: 1 finding(s) (error=1 warning=0 info=0)
```

Exit code `1` means error-severity violations (safe for CI). A worked multi-rule sample lives under [`examples/basic-project/`](./examples/basic-project/).

## What you can enforce today

| Rule | Purpose |
| --- | --- |
| `no-forbidden-imports` | Block prohibited import specifiers/paths |
| `dependency-allowlist` | Allow only configured import patterns |
| `architecture-boundaries` | Enforce allowed layer dependency directions |
| `package-boundaries` | Enforce allowed package dependency directions |
| `no-circular-dependencies` | Detect cycles among resolved local imports |
| `protected-paths` | Flag changes under protected globs |
| `required-tests` | Require mapped tests when sources change (optional change-set mode) |
| `required-files` | Require companion files when paths change |
| `required-migrations` | Require migration companions (exist + change-set coupling) |
| `file-scope` | Restrict which paths may change (`allow` / `deny`) |
| `ownership` | Require ownership coverage for changed paths |
| `naming-conventions` | Enforce basename styles or regexes |
| `changelog-required` | Require changelog updates in the change set |
| `documentation-required` | Require docs updates alongside matching sources |
| `commit-message` | Enforce commit subject policies for `--base` ranges |

Analyzers ship for **TypeScript**, **JavaScript** (including TSX/JSX), **Python**, **Go**, **Java**, and **C#**. Path-based rules apply to any changed file.

## Configuration (minimal)

```yaml
version: 1

rules:
  no-forbidden-imports:
    severity: error
    options:
      forbidden:
        - lodash

  protected-paths:
    severity: warning
    options:
      paths:
        - "src/generated/**"
```

Full schema and rule options: [docs/configuration.md](./docs/configuration.md), [docs/rules.md](./docs/rules.md).

## CLI

| Command | Description |
| --- | --- |
| `axiomlet init` | Scaffold `.axiomlet.yml` (`--force` to overwrite) |
| `axiomlet check` | Evaluate policies against Git changes |
| `axiomlet check --staged` | Staged changes only |
| `axiomlet check --base <ref>` | Diff against a Git ref |
| `axiomlet check --format json` | Machine-readable JSON output |
| `axiomlet check --format sarif` | SARIF 2.1.0 for GitHub code scanning |
| `axiomlet check --format annotations` | GitHub Actions workflow commands for PR annotations |
| `axiomlet check --format markdown` | Markdown for Actions job summaries |
| `axiomlet check --severity warning` | Minimum severity to report |
| `axiomlet check --baseline` | Exclude known findings via a baseline file |
| `axiomlet baseline update` | Snapshot current findings into a baseline |
| `axiomlet architecture` | Change-set import graph (human or JSON) |
| `axiomlet rules` | List builtin rules |

Exit codes for `check`: `0` no error findings, `1` error-severity violations, `2` config/usage/execution error. Details: [docs/cli.md](./docs/cli.md).

## CI and hooks

- GitHub Action: root [`action.yml`](./action.yml) (Marketplace) and [`action/`](./action/) (same manifest). Pin `uses: dranzer98/axiomlet/action@v0.2.0` with `version: "0.2.0"` today; root pin `uses: dranzer98/axiomlet@vX.Y.Z` after a tag that includes root metadata
- Example workflows: [`examples/github-workflows/policy.yml`](./examples/github-workflows/policy.yml) (SARIF), [`examples/github-workflows/pr-reports.yml`](./examples/github-workflows/pr-reports.yml) (annotations + job summary)
- GitLab CI template: [`integrations/gitlab/axiomlet.gitlab-ci.yml`](./integrations/gitlab/axiomlet.gitlab-ci.yml)
- Hooks: [docs/hooks.md](./docs/hooks.md)

## Documentation

| Doc | Topic |
| --- | --- |
| [docs/concepts.md](./docs/concepts.md) | What / why / how a check works |
| [docs/configuration.md](./docs/configuration.md) | `.axiomlet.yml` schema |
| [docs/rules.md](./docs/rules.md) | Builtin rules and options |
| [docs/supported-languages.md](./docs/supported-languages.md) | Language support |
| [docs/cli.md](./docs/cli.md) | Commands and flags |
| [docs/reporting.md](./docs/reporting.md) | Human, JSON, SARIF, annotations, and markdown formats |
| [docs/adoption.md](./docs/adoption.md) | Suppressions and baselines |
| [docs/monorepo.md](./docs/monorepo.md) | Nested package configs |
| [docs/plugins.md](./docs/plugins.md) | Plugin API for custom rules and analyzers |
| [docs/packs.md](./docs/packs.md) | Reusable local policy packs |
| [docs/compatibility.md](./docs/compatibility.md) | Public API and config compatibility |
| [docs/README.md](./docs/README.md) | Full docs index |
| [docs/ci.md](./docs/ci.md) | GitHub Action, GitLab CI, Marketplace notes |
| [docs/hooks.md](./docs/hooks.md) | pre-commit, Git hooks, husky |
| [CHANGELOG.md](./CHANGELOG.md) | Release history (0.2.0 unreleased notes) |
| [CONTRIBUTING.md](./CONTRIBUTING.md) | Development and PRs |

## Development scripts

```bash
pnpm install
pnpm run typecheck
pnpm run lint
pnpm run format:check
pnpm run test
pnpm run build
```

From source, run the CLI with `pnpm axiomlet` or `node dist/cli/bin.js`.

## Versioning

Axiomlet follows [semantic versioning](https://semver.org/). The current package version is `0.2.0`. Pre-`1.0.0` releases may include breaking CLI/config changes in minor bumps; those will be called out in [CHANGELOG.md](./CHANGELOG.md). Compatibility intent for the public API, config `version: 1`, and Plugin API v1 is documented in [docs/compatibility.md](./docs/compatibility.md).

## License

[MIT](./LICENSE)
