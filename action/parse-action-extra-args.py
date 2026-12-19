#!/usr/bin/env python3
"""Parse Axiomlet Action extra args without shell evaluation.

Reads AXIOMLET_INPUT_ARGS from the environment. Writes NUL-separated tokens
to stdout. Empty or whitespace-only input writes nothing.

Parsing rules (POSIX shlex):
- Spaces and newlines separate tokens.
- Single and double quotes group a token; quotes are not part of the token.
- Backslash escapes the next character outside single quotes.
- No command substitution, globbing, or eval.
"""
from __future__ import annotations

import os
import shlex
import sys


def main() -> int:
    raw = os.environ.get("AXIOMLET_INPUT_ARGS", "")
    if raw.strip() == "":
        return 0
    try:
        tokens = shlex.split(raw, posix=True)
    except ValueError as exc:
        print(f"Error: could not parse Action input args: {exc}", file=sys.stderr)
        return 2
    for token in tokens:
        sys.stdout.buffer.write(token.encode("utf-8") + b"\0")
    return 0


if __name__ == "__main__":
    sys.exit(main())
