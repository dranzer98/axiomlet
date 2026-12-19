# `commit-message`

**Default severity:** `error`

Enforce commit **subject** policies for commits in the change-set range (`baseRef...HEAD`). Subjects are loaded with read-only `git log`. Without `--base` (default working tree or `--staged`), the rule produces no findings. A working-tree or `--staged` check can therefore exit 0 even when recent commit subjects would fail this rule. Use `--base` in CI when commit-message policy must run.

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
