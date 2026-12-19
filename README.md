<p align="center">
  <img src="docs/assets/brand/logo.png" alt="Axiomlet" width="280" />
</p>

# Axiomlet

**Check the patch, not just the code.**

Axiomlet is an open-source, local-first, deterministic engineering policy checker. Your team writes explicit rules in `.axiomlet.yml`; Axiomlet evaluates them against a Git change set and reports clear, structured findings, without LLMs, network calls in the core engine, or automatic source edits.

It answers whether the **patch** satisfies configured companions and policies (tests, migrations, docs, architecture, protected paths). It does not prove that tests are adequate, that logic is correct, or that a full-tree lint would be clean.

It complements ESLint, Semgrep, and your test suite. It does not replace them.

AI agents can write plausible code quickly and still skip companion tests, migrations, generated clients, or architecture boundaries. Axiomlet checks the patch against explicit rules before review.

> **Status:** `1.0.1` on npm. Pin in CI. See [CHANGELOG.md](./CHANGELOG.md) and [docs/compatibility.md](./docs/compatibility.md).

## Install

**Requirements:** Node.js 20+, Git on `PATH`. `axiomlet check` must run inside a Git repository with at least one commit.

```bash
# One-off
npx axiomlet --help

# Or add as a dev dependency
npm install -D axiomlet
# pnpm add -D axiomlet
```

```bash
# Inside a Git repository with at least one commit
npx axiomlet init
npx axiomlet check
npx axiomlet rules
```

If you installed from npm, or you are reading this page on npm or Marketplace, start with the five-minute example below. The published package includes the CLI and docs. It does not ship `examples/`.

## Five-minute example

Introduce a layering violation and let Axiomlet fail the staged change set. The commands below write the policy file and stage it with the leak.

```bash
mkdir demo && cd demo
git init
git config user.name "Axiomlet Demo"
git config user.email "demo@axiomlet.local"
mkdir -p src/domain src/infrastructure
echo 'export const id = 1' > src/domain/user.ts
echo 'export const connect = () => {}' > src/infrastructure/db.ts
git add -A && git commit -m "base"
npx axiomlet init
cat > .axiomlet.yml <<'EOF'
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
EOF
cat > src/domain/leak.ts <<'EOF'
import { connect } from "../infrastructure/db.js";
export const bad = connect;
EOF
git add .axiomlet.yml src/domain/leak.ts
npx axiomlet check --staged
```

Example output:

```text
Loaded config: .axiomlet.yml (1 rule enabled)
Changed files (staged): 2
  added=2 modified=0 deleted=0 renamed=0
Language analysis: 2 file(s) analyzed

error architecture-boundaries src/domain/leak.ts:1:25 Layer "domain" must not import layer "infrastructure" (via "../infrastructure/db.js").
  remediation: Allow "infrastructure" in architecture-boundaries layer "domain".mayImport, or remove the dependency.
  path: src/domain/leak.ts -> src/infrastructure/db.ts

Summary: 1 finding(s) (error=1 warning=0 info=0)
```

Companion miss (real CLI; changed source without its test in the change set):

![Terminal screenshot of axiomlet check --staged failing because a changed source file is missing its required test companion](./docs/assets/check-fail-missing-companion.png)

Clean staged check:

![Terminal screenshot of axiomlet check --staged succeeding with no policy violations](./docs/assets/check-pass-clean.png)

Exit code `1` means error-severity violations (safe for CI). More: [docs/getting-started.md](./docs/getting-started.md). Assets: [docs/assets/](./docs/assets/).

## First demo: missing companions

The companion demo lives in the GitHub repository at [`examples/pilot-demo/`](./examples/pilot-demo/). Clone that repository first. The published npm package includes the CLI and docs, and the demo folder is only in the clone.

Copy the baseline into a temporary Git repo, then compare two patches against `main`:

- Passing case: add a source file and its required companions (test, migration down script, migration doc)
- Failing case: add the source file only

```bash
git clone https://github.com/dranzer98/axiomlet.git
cd axiomlet/examples/pilot-demo
./run-demo.sh
# or, after building this repository (path stays valid after the script cds):
AXIOMLET_BIN="node $(pwd)/../../dist/cli/bin.js" ./run-demo.sh
```

The demo workflow is pull-request only: [`examples/pilot-demo/.github/workflows/policy.yml`](./examples/pilot-demo/.github/workflows/policy.yml). A `push` to `main` that compares `origin/main` after the merge sees an empty change set.

Failing check (real CLI; source added without its test):

![Terminal screenshot of axiomlet check --base main failing because src/domain/invite.ts is missing tests/domain/invite.test.ts](./docs/assets/pilot-demo-fail-source-only.png)

Passing check (real CLI; source and required companions present):

![Terminal screenshot of axiomlet check --base main succeeding after source and required companions are present](./docs/assets/pilot-demo-pass-companions.png)

## Configuration (minimal)

```yaml
version: 1

rules:
  no-forbidden-imports:
    severity: error
    options:
      forbidden:
        - lodash

  required-tests:
    severity: error
    options:
      mappings:
        - source: "src/**/*.ts"
          test: "tests/**/*.test.ts"
          mode: exists
```

Full schema: [docs/configuration.md](./docs/configuration.md). Rule catalog: [docs/rules.md](./docs/rules.md).

## What you can enforce today

| Capability | Examples |
| --- | --- |
| Architecture and dependencies | `architecture-boundaries`, `package-boundaries`, `no-forbidden-imports`, `dependency-allowlist`, `no-circular-dependencies` |
| Patch companions | `required-tests`, `required-files`, `required-migrations`, `changelog-required`, `documentation-required` |
| Change scope | `protected-paths`, `file-scope`, `ownership`, `naming-conventions`, `commit-message` |
| Consistency (optional) | `api-documentation`, `env-consistency`, `config-consistency`, `generated-files` |

## Supported languages

Import analysis ships for **TypeScript**, **JavaScript** (TSX/JSX), **Python**, **Go**, **Java**, **C#**, **Rust**, and **C/C++**. Path-based rules apply to any changed file. Limits: [docs/supported-languages.md](./docs/supported-languages.md).

TypeScript, JavaScript, Python, Go, Java, and C# extract imports from source; Java maps non-wildcard type imports to in-repo `.java` paths, and C# maps type-like `using` directives to in-repo `.cs` paths. Rust is level 1 syntax-aware `use`/`mod` analysis with optional offline Cargo metadata, and C/C++ is level 1 syntax-aware `#include` analysis with an optional compile database; see [docs/supported-languages.md](./docs/supported-languages.md).

## CLI

| Command | Description |
| --- | --- |
| `axiomlet init` | Scaffold `.axiomlet.yml` |
| `axiomlet check` | Evaluate policies against Git changes |
| `axiomlet check --staged` | Index snapshot only |
| `axiomlet check --base <ref>` | Diff against a Git ref; policy, in-repo packs, plugins, and baselines come from that trusted ref |
| `axiomlet check --format json\|sarif\|annotations\|markdown` | Machine / CI formats |
| `axiomlet baseline update` | Snapshot findings into a baseline |
| `axiomlet architecture` | Change-set import graph |
| `axiomlet rules` | List builtin rules |

Exit codes for `check`: `0` no error findings, `1` error-severity violations, `2` config/usage/execution error. Details: [docs/cli.md](./docs/cli.md).

## CI

- GitHub Action: root [`action.yml`](./action.yml) and [`action/`](./action/). Pin `uses: dranzer98/axiomlet@v1.0.1` or `uses: dranzer98/axiomlet/action@v1.0.1` with `version: "1.0.1"`. Omitting `base` on pull_request jobs infers the PR base; otherwise pass `base` (or `staged`) explicitly.
- Examples: [`examples/github-workflows/`](./examples/github-workflows/)
- GitLab: [`integrations/gitlab/axiomlet.gitlab-ci.yml`](./integrations/gitlab/axiomlet.gitlab-ci.yml)
- Docs: [docs/ci/index.md](./docs/ci/index.md), [docs/hooks.md](./docs/hooks.md)

## Documentation

| Doc | Topic |
| --- | --- |
| [docs/index.md](./docs/index.md) | Docs landing and task index |
| [docs/getting-started.md](./docs/getting-started.md) | Install through first fix |
| [docs/concepts.md](./docs/concepts.md) | Patch completeness and change sets |
| [docs/architecture.md](./docs/architecture.md) | Engine pipeline |
| [docs/troubleshooting.md](./docs/troubleshooting.md) | Common failures |

## Limitations and non-goals

- Does not prove test sufficiency, migration correctness, or documentation accuracy
- Does not replace compilers, linters, secret scanners, or AI review tools
- Does not call network APIs from the core engine; plugins and packs are offline-only
- Does not auto-fix source
- Full rustc and libclang resolution are out of scope; see [docs/supported-languages.md](./docs/supported-languages.md)
- tsconfig files outside the repository are skipped
- Absolute pack or plugin paths remain allowed on working-tree checks

## Development

```bash
pnpm install
pnpm run typecheck
pnpm run lint
pnpm run format:check
pnpm run test
pnpm run build
```

See [CONTRIBUTING.md](./CONTRIBUTING.md).

## Versioning and license

Semantic versioning; current package version `1.0.1`. Breaking CLI/config changes require a major version and must be called out in [CHANGELOG.md](./CHANGELOG.md). Compatibility: [docs/compatibility.md](./docs/compatibility.md).

[MIT](./LICENSE)
