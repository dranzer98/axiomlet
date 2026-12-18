# Suppressions and baselines

Teams adopting Axiomlet often need two controls:

1. **Suppressions** (exceptions) for known, explained cases
2. **Baselines** so existing violations do not fail CI while new ones still do

Baseline create/update details live in [baselines.md](./baselines.md). This page covers shared identity, suppressions, and filter order.

## Finding identity

`ruleId` + `filePath` + `line` (0 if unknown) + `column` (0 if unknown) + `message`

Identity is computed the same way for config suppressions, inline directives, and baseline files. Filters run **after** severity filtering and **before** reporters and exit-code decisions.

Order:

1. Engine findings
2. `--severity` filter
3. Config suppressions
4. Inline suppressions
5. Optional `--update-baseline` write
6. Baseline exclusion (when enabled)
7. Report + exit code (`0` / `1` / `2`)

## Config suppressions

In `.axiomlet.yml`:

```yaml
suppressions:
  - rule: no-forbidden-imports
    reason: Legacy vendor SDK until the Q3 migration lands
    paths:
      - "src/legacy/**"
    expires: "2026-09-30"
```

| Field | Required | Description |
| --- | --- | --- |
| `rule` | yes | Builtin rule id |
| `reason` | yes | Non-empty explanation (required; empty reasons are rejected) |
| `paths` | no | Glob list; when omitted or empty, all paths for that rule are suppressed |
| `expires` | no | Inclusive end date (`YYYY-MM-DD`, UTC calendar day). After that day the entry no longer suppresses and matching findings fail again. |

Config suppressions apply to path-only findings (no line) as well as located findings. Expired entries are ignored at filter time (they do not need to be deleted from config to fail again).

## Inline suppressions

Place a comment with a required reason after `--`:

```ts
// axiomlet-disable-next-line no-forbidden-imports -- vendor lock-in until wrapper ships
import _ from "lodash";
```

```ts
const legacy = 1; // axiomlet-disable-line naming-conventions -- temporary bridge name
```

Also supported: `# ...` (Python-style) and `/* ... */` block comments.

| Directive | Effect |
| --- | --- |
| `axiomlet-disable-next-line <rule> -- <reason>` | Suppresses that rule on the next line |
| `axiomlet-disable-line <rule> -- <reason>` | Suppresses that rule on the same line |

Directives without a non-empty reason are ignored (they do not suppress). Path-only findings cannot be suppressed inline; use config suppressions instead.

## Baselines (summary)

A baseline is a deterministic JSON snapshot of known findings (default: `.axiomlet-baseline.json`). Findings whose identity appears in the baseline are excluded from the report and from exit code `1`. New findings still fail.

```bash
axiomlet baseline update
axiomlet check --baseline
axiomlet check --no-baseline
```

Full guide: [baselines.md](./baselines.md).

## Human reporter notes

When suppressions or baselines remove findings, the human preamble may include:

```text
Suppressed: 2 finding(s)
Baselined: 5 finding(s) (.axiomlet-baseline.json)
Updated baseline: .axiomlet-baseline.json (5 finding(s))
```

JSON and SARIF outputs contain only the remaining active findings.
