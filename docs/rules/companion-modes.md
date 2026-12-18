# Companion and relationship rules

Several builtins couple a changed path to another path. They stay **separate rules** on purpose (config `version: 1`). Pick by enforcement semantics:

| Rule | What must be true |
| --- | --- |
| [`required-files`](./required-files.md) | Companion path by `mode` (`exists` default, or `changed` / `exists-and-changed`) |
| [`required-tests`](./required-tests.md) | Mapped test by per-mapping `mode` (`exists` default); optional legacy `requireInChangeSet` upgrades default `exists` to `exists-and-changed` |
| [`required-migrations`](./required-migrations.md) | Default hybrid: companion **exists**; on **add/rename**, also **in change set**. Optional `mode` overrides |
| [`changelog-required`](./changelog-required.md) | Configured changelog path must be **in the change set** (existence alone is not enough) |
| [`documentation-required`](./documentation-required.md) | At least one matching docs path must be **in the change set** |
| [`api-documentation`](./api-documentation.md) | Changed API **sources** require docs in the change set (optional) and each **exported symbol** must be mentioned in matching docs |
| [`generated-files`](./generated-files.md) | Generator **inputs** that change require matching **outputs** (or a **stamp**) in the change set; optional stamps must match a deterministic hash of inputs+outputs |

Do not treat these as one shared DSL. Shared pieces are only glob matching and `mapGlobPath` wildcard substitution. A future unify would be additive; it is not required for patch completeness.

## Companion modes

| Mode | Meaning |
| --- | --- |
| `exists` | Companion path must exist in the selected Git snapshot |
| `changed` | Companion path must appear in the current change set |
| `exists-and-changed` | Both of the above |

Modes check presence and/or patch inclusion only. They do not validate companion file contents.
