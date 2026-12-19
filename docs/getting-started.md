# Getting started

## Requirements

- Node.js 20+
- Git on `PATH`

## Install

```bash
# One-off
npx axiomlet --help

# Or add as a dev dependency
npm install -D axiomlet
# pnpm add -D axiomlet
```

## Initialize

In a Git repository:

```bash
npx axiomlet init
npx axiomlet rules
```

`init` scaffolds `.axiomlet.yml`. Edit layers, forbidden imports, and companion requirements to match your tree. See [configuration.md](./configuration.md).

## First check

```bash
npx axiomlet check
npx axiomlet check --staged
npx axiomlet check --base origin/main
```

`--base` loads `.axiomlet.yml` from `origin/main`, not from the candidate branch tip. See [cli.md](./cli.md).

Exit codes: `0` no error findings, `1` error-severity violations, `2` config/usage/execution error. Details: [cli.md](./cli.md).

## Five-minute example

Scaffold a tiny layered layout, introduce a domain → infrastructure import, and let Axiomlet fail the change set.

```bash
mkdir demo && cd demo
git init
mkdir -p src/domain src/infrastructure
echo 'export const id = 1' > src/domain/user.ts
echo 'export const connect = () => {}' > src/infrastructure/db.ts
git add -A && git commit -m "base"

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
```

```bash
cat > src/domain/leak.ts <<'EOF'
import { connect } from "../infrastructure/db.js";
export const bad = connect;
EOF
git add src/domain/leak.ts

npx axiomlet check --staged
```

Expected shape of output:

```text
Loaded config: .axiomlet.yml (1 rules enabled)
Changed files (staged): 1
...
error architecture-boundaries src/domain/leak.ts Layer "domain" must not import layer "infrastructure" ...
Summary: 1 finding(s) (error=1 warning=0 info=0)
```

A worked multi-rule sample lives under [`examples/basic-project/`](../examples/basic-project/).

Real CLI screenshots (see [assets/README.md](./assets/README.md) for alt text):

![Terminal screenshot of axiomlet check --staged failing because a changed source file is missing its required test companion](./assets/check-fail-missing-companion.png)

![Terminal screenshot of axiomlet check --staged succeeding with no policy violations](./assets/check-pass-clean.png)

Earlier text captures (architecture-boundaries scenario): [check-fail.txt](./assets/check-fail.txt), [check-pass.txt](./assets/check-pass.txt).

## Understanding findings

Each finding names the rule, path, reason, and a remediation hint. Reporters: [reporting.md](./reporting.md).

## Fixing a finding

1. Change the code or the change set so the policy holds (add the companion test/doc/migration, remove the forbidden import, adjust the layer).
2. Or, when adopting on a large repo, suppress with a required reason or baseline known findings: [adoption.md](./adoption.md), [baselines.md](./baselines.md).

Do not expect Axiomlet to rewrite source. It is read-only.

## Next

- [Concepts](./concepts.md) - patch completeness and change-set modes
- [Rules](./rules.md) - builtin catalog
- [CI](./ci/index.md) - pin versions in pipelines
