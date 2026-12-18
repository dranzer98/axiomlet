#!/usr/bin/env bash
# Infer a Git base ref for the Axiomlet GitHub Action when inputs.base is omitted.
# Prints origin/<ref> on success. Exits 2 with a clear error when inference fails.
# Keep this file identical to the repository-root resolve-action-base.sh copy.
set -euo pipefail

emit_origin_ref() {
  local ref="$1"
  if [[ -z "${ref}" ]]; then
    return 1
  fi
  printf 'origin/%s\n' "${ref}"
}

if [[ -n "${GITHUB_BASE_REF:-}" ]]; then
  emit_origin_ref "${GITHUB_BASE_REF}"
  exit 0
fi

if [[ -n "${GITHUB_EVENT_PATH:-}" && -f "${GITHUB_EVENT_PATH}" ]]; then
  EVENT_REF="$(
    python3 - <<'PY'
import json
import os
import sys

path = os.environ["GITHUB_EVENT_PATH"]
try:
    with open(path, encoding="utf-8") as handle:
        event = json.load(handle)
except (OSError, json.JSONDecodeError) as exc:
    print(f"warning: could not parse GITHUB_EVENT_PATH ({exc})", file=sys.stderr)
    sys.exit(0)

pull_request = event.get("pull_request")
if not isinstance(pull_request, dict):
    sys.exit(0)

base = pull_request.get("base")
if not isinstance(base, dict):
    sys.exit(0)

ref = base.get("ref")
if isinstance(ref, str) and ref.strip():
    print(ref.strip())
PY
  )"
  if [[ -n "${EVENT_REF}" ]]; then
    emit_origin_ref "${EVENT_REF}"
    exit 0
  fi
fi

cat >&2 <<'EOF'
Error: Axiomlet GitHub Action could not determine a Git base ref for CI.

A clean checkout has no uncommitted changes, so a working-tree-only
`axiomlet check` can pass with zero findings without evaluating the PR diff.

Fix one of:
  - Pass `with.base` (for example `origin/main` or `origin/${{ github.base_ref }}`)
  - Set `with.staged: true` when you intentionally want staged changes only
  - Run on a `pull_request` / `pull_request_target` event so the Action can
    infer the base from GITHUB_BASE_REF or GITHUB_EVENT_PATH
EOF
exit 2
