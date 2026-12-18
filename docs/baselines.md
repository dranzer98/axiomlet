# Baselines

Baselines let teams adopt Axiomlet without failing CI on every historical finding. New findings still fail; known ones are excluded until you refresh or remove them.

For suppressions (explained exceptions) and filter order, see [adoption.md](./adoption.md).

## Why baselines exist

Large repositories often have a backlog of policy gaps. A baseline is a deterministic JSON snapshot of known finding identities so you can enforce "no new violations" while you burn down the backlog.

## Finding identity

Baselines use the same identity as suppressions:

`ruleId` + `filePath` + `line` (0 if unknown) + `column` (0 if unknown) + `message`

## File shape

Default path: `.axiomlet-baseline.json`.

```json
{
  "version": 1,
  "findings": [
    {
      "ruleId": "no-forbidden-imports",
      "filePath": "src/a.ts",
      "message": "Forbidden import \"lodash\"",
      "location": { "line": 1, "column": 10 }
    }
  ]
}
```

Findings whose identity appears in the baseline are excluded from the report and from exit code `1`. Documents omit timestamps so regeneration stays bit-stable for the same finding set.

## Enable

- Config: `baseline: .axiomlet-baseline.json`
- CLI: `axiomlet check --baseline` or `axiomlet check --baseline path/to/file.json`
- Disable for one run: `axiomlet check --no-baseline`

A missing baseline file is treated as empty (no exclusions). Invalid JSON or schema yields exit `2`.

## Create or update

```bash
axiomlet baseline update
axiomlet baseline update --output .axiomlet-baseline.json
axiomlet check --update-baseline
axiomlet check --update-baseline .axiomlet-baseline.json
```

Update writes findings **after** suppressions (suppressed items are not baselined), then applies the new baseline so the same run exits clean for those identities.

## CI safety

- Pin Axiomlet and keep the baseline file in version control.
- Prefer updating baselines in intentional PRs, not silently in every job.
- Renames do not automatically inherit an unrelated baseline identity; treat moved findings as new unless you refresh.

## Limits

- Baselines quiet exact identities; they do not validate that the underlying issue is fixed.
- Path-only findings use line/column `0` in the identity.
- Inline suppressions cannot target path-only companion findings; use config suppressions or baselines instead.
