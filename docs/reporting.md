# Reporting formats

`axiomlet check` supports five output formats via `--format`: `human` (default), `json`, `sarif`, `annotations`, and `markdown`. Exit codes are the same for every format: `0` clean, `1` error-severity violations, `2` config/usage/execution error.

## Human (`--format human`, default)

Prints a short run preamble, one finding per block, then a summary.

Each finding line includes:

- severity
- rule id
- repository-relative file path
- `:line` or `:line:column` when the finding carries those fields
- message

A second indented line always shows remediation text:

- rule-provided `Finding.suggestion` when set
- otherwise a stable default: review the change or adjust `.axiomlet.yml`

When a finding carries `dependencyPath`, a third line shows the hop list (`path: a -> b -> c`). Messages may also note whether the edge is direct, a re-export, or a transitive import (with hop counts and alternate-path counts when known).

Analyzer diagnostics (if any) print after findings as a separate section.

Example:

```text
error architecture-boundaries src/domain/leak.ts:1:10 Layer "domain" must not import layer "infrastructure" (via "../infrastructure/db.js").
  remediation: Allow "infrastructure" in architecture-boundaries layer "domain".mayImport, or remove the dependency.
  path: src/domain/leak.ts -> src/infrastructure/db.ts
```

## JSON (`--format json`)

Writes a single JSON document to stdout (no human preamble):

```json
{
  "findings": [
    {
      "ruleId": "no-forbidden-imports",
      "severity": "error",
      "filePath": "src/a.ts",
      "message": "Forbidden import \"lodash\"",
      "location": { "line": 1, "column": 10 },
      "suggestion": "Remove the import or adjust no-forbidden-imports options.forbidden.",
      "dependencyPath": ["src/a.ts", "src/barrel.ts", "src/forbidden.ts"]
    }
  ],
  "summary": { "error": 1, "warning": 0, "info": 0 },
  "diagnostics": [
    {
      "filePath": "src/broken.ts",
      "severity": "error",
      "message": "Failed to read file: ..."
    }
  ]
}
```

`suggestion` is always present (rule text or the default remediation). `location` is omitted when no line/column data exists. `dependencyPath` and `diagnostics` are omitted when empty.

## SARIF (`--format sarif`)

Writes a SARIF 2.1.0 document suitable for GitHub code scanning upload.

Mapping:

| Finding field | SARIF |
| --- | --- |
| `ruleId` | `results[].ruleId` and `tool.driver.rules[].id` |
| `severity` `error` / `warning` / `info` | `results[].level` `error` / `warning` / `note` |
| `message` | `results[].message.text` |
| `filePath` | `locations[].physicalLocation.artifactLocation.uri` |
| `location.line` / `column` / ends | `region.startLine` / `startColumn` / `endLine` / `endColumn` |
| remediation (`suggestion` or default) | `results[].properties.remediation` and rule `help.text` |

Paths are repository-relative. Empty runs emit `results: []` with an empty `rules` array.

### GitHub Actions upload sketch

```yaml
- name: Run Axiomlet (SARIF)
  run: npx axiomlet check --base origin/main --format sarif > axiomlet.sarif
  continue-on-error: true

- name: Upload SARIF
  uses: github/codeql-action/upload-sarif@v3
  with:
    sarif_file: axiomlet.sarif
```

Use `continue-on-error` (or a dedicated step that always uploads) when you want code scanning alerts even if the check exits `1`. Prefer publishing a pinned `axiomlet` version when available; until then install from source as in [ci.md](./ci/index.md).

## Annotations (`--format annotations`)

Writes [GitHub Actions workflow commands](https://docs.github.com/en/actions/using-workflows/workflow-commands-for-github-actions#setting-an-error-message) so findings appear as inline pull-request annotations when the command runs inside Actions.

Severity mapping:

| Finding severity | Workflow command |
| --- | --- |
| `error` | `::error` |
| `warning` | `::warning` |
| `info` | `::notice` |

Each line includes `file`, optional `line` / `col` / `endLine` / `endColumn`, and `title` set to the rule id. The message body includes the finding text, remediation, and optional dependency path. Special characters (`%`, newlines, property delimiters) are percent-encoded per GitHub's rules.

Empty runs emit no lines. Outside Actions the same stdout is plain text and does nothing special; the engine stays local-first.

```bash
npx axiomlet@0.4.1 check --base origin/main --format annotations
```

## Markdown (`--format markdown`)

Writes a Markdown report intended for the GitHub Actions job summary (`$GITHUB_STEP_SUMMARY`). The engine only prints Markdown; the workflow appends it.

```yaml
- name: Axiomlet job summary
  run: npx axiomlet@0.4.1 check --base origin/main --format markdown >> "$GITHUB_STEP_SUMMARY"
```

The report includes a title, optional human preamble as blockquotes, finding headings with severity / rule / path, remediation bullets, dependency paths, and analyzer diagnostics when present.

Full pull-request-oriented workflow example (annotations + job summary + optional SARIF): [`examples/github-workflows/pr-reports.yml`](../examples/github-workflows/pr-reports.yml). See also [ci.md](./ci/index.md).
