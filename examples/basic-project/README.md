# Example: basic project

A small layered TypeScript layout that demonstrates five of Axiomlet's builtin rules.

## Layout

```text
src/
  domain/user.ts           # domain entity
  application/service.ts   # application service (imports domain)
  infrastructure/db.ts     # infrastructure adapter
  generated/schema.ts      # protected / generated path
tests/
  domain/user.test.ts
  application/service.test.ts
.axiomlet.yml
```

## Prerequisites

Build Axiomlet from the repository root:

```bash
cd ../..
pnpm install
pnpm run build
```

This example is **not** a standalone npm package. It is meant to be checked with the CLI you just built.

## Walkthrough

Axiomlet reports findings for **Git changes**. From this directory, inside a clone of the Axiomlet repo, you can stage intentional violations and run:

```bash
# From examples/basic-project/
node ../../dist/cli/bin.js init --force   # optional; config already present
node ../../dist/cli/bin.js rules
node ../../dist/cli/bin.js check --help
```

To see violations locally without polluting the main repo history, copy this folder into a temporary Git repo:

```bash
TMP=$(mktemp -d)
cp -R . "$TMP/demo"
cd "$TMP/demo"
git init
git config user.name "Axiomlet Demo"
git config user.email "demo@axiomlet.local"
git add -A && git commit -m "base"

# Introduce a domain → infrastructure import (architecture-boundaries + often forbidden)
cat > src/domain/bad.ts <<'EOF'
import { connect } from "../infrastructure/db.js";
export const leak = connect;
EOF

git add src/domain/bad.ts
node /path/to/axiomlet/dist/cli/bin.js check --staged
```

Expected themes in the output (exact messages may vary):

- `architecture-boundaries`: domain must not import infrastructure
- `required-tests`: `tests/domain/bad.test.ts` missing
- Optionally edit `src/generated/schema.ts` and observe `protected-paths` / `file-scope`

## Honest scope

This example uses TypeScript only. Path-based rules would still apply if you added other languages; import-based rules need a matching analyzer (see `docs/supported-languages.md`).
