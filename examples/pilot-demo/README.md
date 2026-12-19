# Example: pilot demo (missing companions)

A small service layout that shows Axiomlet companion checks on a Git change set. The baseline already has a session module, its tests, and a complete `001_sessions` migration. Two overlays then model pull-request patches:

| Case | Change set | Expected result |
| --- | --- | --- |
| `cases/pass/` | New source plus required companions (test, down migration, migration doc) | `axiomlet check --base main` exits `0` |
| `cases/fail/` | New source only | `axiomlet check --base main` exits `1` (`required-tests`) |

Policy: [`.axiomlet.yml`](./.axiomlet.yml) (`required-tests` and `required-migrations`).

CI sample: [`.github/workflows/policy.yml`](./.github/workflows/policy.yml). It runs on `pull_request` only. A `push` job that compares `origin/main` after the merge sees an empty change set and can pass without evaluating the landed patch.

This example is not a standalone npm package. Copy it into a temporary Git repository, then run a pinned CLI.

## Layout

```text
src/domain/session.ts
src/application/session-service.ts
src/infrastructure/session-store.ts
tests/domain/session.test.ts
tests/application/session-service.test.ts
db/migrations/001_sessions.up.sql
db/migrations/001_sessions.down.sql
docs/migrations/001_sessions.md
.axiomlet.yml
.github/workflows/policy.yml
cases/pass/     # source + required companions
cases/fail/     # source only
run-demo.sh
```

## Run both cases

From this directory:

```bash
./run-demo.sh
# or, after building Axiomlet at the repo root (from this directory):
AXIOMLET_BIN="node $(pwd)/../../dist/cli/bin.js" ./run-demo.sh
```

Manual walkthrough (failing case):

```bash
TMP=$(mktemp -d)
mkdir -p "$TMP/demo"
cp -R .axiomlet.yml src tests db docs "$TMP/demo"
cd "$TMP/demo"
git init -b main
git config user.name "Axiomlet Demo"
git config user.email "demo@axiomlet.local"
git add -A && git commit -m "base"
cp -R /path/to/examples/pilot-demo/cases/fail/. .
git checkout -b demo/fail
git add -A && git commit -m "source only"
npx --yes axiomlet@1.0.0 check --base main
```

Failing output (real CLI; source added without its test):

![Terminal screenshot of axiomlet check --base main failing because src/domain/invite.ts is missing tests/domain/invite.test.ts](../../docs/assets/pilot-demo-fail-source-only.png)

Passing case: copy `cases/pass/` instead of `cases/fail/` (source, test, migration up/down, and migration doc).

![Terminal screenshot of axiomlet check --base main succeeding after source and required companions are present](../../docs/assets/pilot-demo-pass-companions.png)

Transcripts: [pilot-demo-fail-source-only.txt](../../docs/assets/pilot-demo-fail-source-only.txt), [pilot-demo-pass-companions.txt](../../docs/assets/pilot-demo-pass-companions.txt).

## Honest scope

Companion rules check path presence and change-set inclusion. They do not prove that tests are adequate, migrations are correct, or docs are accurate. `required-tests` here uses the default `exists` mode: a new source file needs a mapped test path in the snapshot. `required-migrations` requires companions in the same change set when an `.up.sql` file is added.
