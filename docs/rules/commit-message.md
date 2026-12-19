# `commit-message`

**Default severity:** `error`

Enforce commit **subject** policies for commits in the change-set range (`baseRef...HEAD`). Subjects are loaded with read-only `git log`. The rule requires `--base`. When it is enabled and `--base` is absent (default working tree or `--staged`), Axiomlet emits an explicit `commit-message` finding instead of reporting nothing. That finding uses the rule severity, so an error-severity rule fails the check (exit `1`). The GitHub Action already passes the pull request base, so Action runs keep inspecting subjects.

Findings use the synthetic path `.git/commit-message` so reporters and config suppressions still apply.

### Options

| Key | Type | Required | Description |
| --- | --- | --- | --- |
| `subjectPattern` | `string` | yes | RegExp source; every subject must match |
| `maxSubjectLength` | `number` | no | Positive integer max subject length |
| `forbidPrefixes` | `string[]` | no | Case-sensitive forbidden subject prefixes |

### Example

```yaml
commit-message:
  severity: error
  options:
    subjectPattern: "^(feat|fix|docs|chore)(\\(.+\\))?: .+"
    maxSubjectLength: 72
    forbidPrefixes:
      - WIP
      - fixup!
```

---
