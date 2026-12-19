#!/usr/bin/env bash
# Reproduce the pilot-demo pass and fail checks in temporary Git repos.
# Usage:
#   ./run-demo.sh
#   AXIOMLET_BIN="node $(pwd)/../../dist/cli/bin.js" ./run-demo.sh
#     (run that from examples/pilot-demo so the path stays valid after this script cds)

set -euo pipefail

ROOT="$(cd "$(dirname "$0")" && pwd)"
AXIOMLET_BIN="${AXIOMLET_BIN:-npx --yes axiomlet@1.0.1}"

copy_baseline() {
  local dest="$1"
  mkdir -p "$dest"
  cp -R "$ROOT/.axiomlet.yml" "$ROOT/src" "$ROOT/tests" "$ROOT/db" "$ROOT/docs" "$dest/"
}

init_repo() {
  local dest="$1"
  git -C "$dest" init -b main >/dev/null
  git -C "$dest" config user.name "Axiomlet Demo"
  git -C "$dest" config user.email "demo@axiomlet.local"
  git -C "$dest" config commit.gpgsign false
  git -C "$dest" add -A
  git -C "$dest" commit -m "base" >/dev/null
}

apply_case() {
  local dest="$1"
  local case_name="$2"
  cp -R "$ROOT/cases/$case_name/." "$dest/"
  git -C "$dest" checkout -b "demo/$case_name" >/dev/null 2>&1
  git -C "$dest" add -A
  git -C "$dest" commit -m "demo $case_name" >/dev/null
}

run_case() {
  local case_name="$1"
  local expected="$2"
  local dest
  dest="$(mktemp -d "${TMPDIR:-/tmp}/axiomlet-pilot-demo-${case_name}-XXXX")"
  copy_baseline "$dest"
  init_repo "$dest"
  apply_case "$dest" "$case_name"

  echo "===== $case_name ====="
  echo "cwd: $dest"
  set +e
  (
    cd "$dest"
    # shellcheck disable=SC2086
    $AXIOMLET_BIN check --base main
  )
  local code=$?
  set -e
  echo "exit:$code"
  if [[ "$code" -ne "$expected" ]]; then
    echo "expected exit $expected for $case_name, got $code" >&2
    exit 1
  fi
}

run_case fail 1
echo
run_case pass 0
