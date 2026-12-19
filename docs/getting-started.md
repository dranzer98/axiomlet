# Getting started

## Requirements

- Node.js 20+
- Git on `PATH`
- A Git repository with at least one commit. `axiomlet check` must run inside a Git repository.

## Install

```bash
# One-off
npx axiomlet --help

# Or add as a dev dependency
npm install -D axiomlet
# pnpm add -D axiomlet
```

## Initialize

In a Git repository with at least one commit:

```bash
npx axiomlet init
npx axiomlet rules
```

`init` scaffolds `.axiomlet.yml` on disk and leaves the file untracked. Edit layers, forbidden imports, and companion requirements to match your tree. See [configuration.md](./configuration.md).

## First check

Run a working-tree check first. That mode reads `.axiomlet.yml` from disk, so it succeeds after `init` even before the policy file is staged:

```bash
npx axiomlet check
```

`--staged` reads `.axiomlet.yml` from the Git index. Stage the policy file before that mode:

```bash
git add .axiomlet.yml
npx axiomlet check --staged
```

`--base <ref>` loads `.axiomlet.yml` from `<ref>`, not from the candidate branch tip. Commit the policy on that ref first, and pass a local ref that exists in this clone:

```bash
git config user.name "Axiomlet Demo"
git config user.email "demo@axiomlet.local"
git add .axiomlet.yml && git commit -m "Add Axiomlet policy"
npx axiomlet check --base "$(git branch --show-current)"
```

Pass `origin/main` only after a remote is added and that remote-tracking ref exists. See [cli.md](./cli.md).

Exit codes: `0` no error findings, `1` error-severity violations, `2` config/usage/execution error. Details: [cli.md](./cli.md).

## First demo: missing companions

Work through [`examples/pilot-demo/`](../examples/pilot-demo/) before the architecture walkthrough below. That folder lives in the GitHub repository. The npm package does not ship `examples/`, so clone first. The baseline is a small service with tests and a complete migration. Two overlays then model pull-request patches:

- Passing: add `src/domain/invite.ts` together with `tests/domain/invite.test.ts` and the `002_invites` migration companions
- Failing: add `src/domain/invite.ts` only

```bash
git clone https://github.com/dranzer98/axiomlet.git
cd axiomlet/examples/pilot-demo
./run-demo.sh
```

`./run-demo.sh` copies the baseline into temporary Git repos, commits each overlay on a branch, and runs `axiomlet check --base main`. The sample workflow is pull-request only.

![Terminal screenshot of axiomlet check --base main failing because src/domain/invite.ts is missing tests/domain/invite.test.ts](./assets/pilot-demo-fail-source-only.png)

![Terminal screenshot of axiomlet check --base main succeeding after source and required companions are present](./assets/pilot-demo-pass-companions.png)

## Five-minute example

Scaffold a tiny layered layout, write a one-rule policy, introduce a domain-to-infrastructure import, and let Axiomlet fail the staged change set. `init` writes a multi-rule starter; the next command replaces it. Stage `.axiomlet.yml` so `--staged` can load policy from the index.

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

Expected output:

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

The companion demo is [`examples/pilot-demo/`](../examples/pilot-demo/) in a clone of this repository. A later multi-rule sample lives under [`examples/basic-project/`](../examples/basic-project/).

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
