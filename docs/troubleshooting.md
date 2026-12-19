# Troubleshooting

Practical issues seen with the current CLI and Action. Prefer precise config fixes over weakening policies globally.

## Configuration

| Symptom | Likely cause | What to try |
| --- | --- | --- |
| Exit `2` on start | Unknown keys, invalid rule options, bad YAML | Read the error text; fail-closed validation rejects extras. See [configuration.md](./configuration.md). |
| Rule never fires | Rule not listed under `rules`, or path excluded | `axiomlet rules`; check `include` / `exclude` and nested package partitions ([monorepo.md](./monorepo.md)). |
| Companion finding on every run | Mode expects `changed` or `exists-and-changed` | Confirm companion mode in [rules](./rules.md); `exists` only checks snapshot presence. |

## Git and change sets

| Symptom | Likely cause | What to try |
| --- | --- | --- |
| `--base` cannot resolve ref | Shallow clone | `fetch-depth: 0` / `GIT_DEPTH: 0` ([ci/index.md](./ci/index.md)). |
| `--staged` disagrees with editor buffer | Analysis, policy config, and stamps use the index, not dirty WT bytes | Stage the intended content, or run without `--staged`. |
| Deleted companion still "exists" on `--staged` | Companion blob remains in the index | Stage the deletion too, or use working-tree check. |
| Local `.axiomlet.yml` edit ignored under `--staged` | Policy is read from the Git index | Stage the config change, or run a working-tree check. |
| `--base` still enforces old rules after a policy edit on the branch | `--base` loads policy from the `--base` ref | Land the policy change on the target branch, or preview with `--policy-ref HEAD`. |
| `--base` exits `2` with no `.axiomlet.yml` | Trusted revision has no policy file yet | Commit policy on the base branch first, or run `--policy-ref HEAD` for the introducing PR. |
| `--base` / `--staged` exits `2` for a pack or plugin | In-repo pack or plugin is missing from the policy snapshot, or a package-name extension was used | Land the pack/plugin on the trusted revision, or pass `--allow-package-extensions` only when you accept `node_modules` code. |
| `--config` path not found | Working-tree path is missing on disk, or `--staged` / `--base` in-repo path is missing from the trusted snapshot | Point `--config` at a file that exists on disk for working-tree checks. For `--staged` / `--base`, land the in-repo file on the index or base ref, or use a path outside the repository. |
| Stamp mismatch only on working-tree check | Dirty outputs/stamp on disk; index/`HEAD` still match | Regenerate and stage stamp+outputs together, or fix the working tree. |

## Analyzers

| Symptom | Likely cause | What to try |
| --- | --- | --- |
| Rust level-2 edges missing under `--staged` / `--base` | Snapshot materialize failed, Cargo is missing, or `languages.rust.cargoMetadata` is false | Read the analyzer warning; see [supported-languages.md](./supported-languages.md). |
| C++ angle include unresolved | No matching `compile_commands` entry or `includePaths` | Exact/suffix path match only (not basename). Configure `languages.cpp`. |
| TS path alias missing on `--staged` / `--base` after a package `extends` | Local `node_modules` is missing the package tsconfig, or the resolved file sits outside the repository | Install the package locally, vendor the base tsconfig, or set `languages.typescript.tsconfig` to an in-repo file. Tsconfig files outside the repository are skipped. |
| C# architecture edge missing for `using Infra;` | Namespace does not map to in-repo `.cs` files, or layer globs do not match the resolved path | Put sources under `Infra/`, `src/Infra/`, or `src/main/csharp/Infra/`, and match those paths in layer globs. |
| `commit-message` finding without inspecting subjects | The rule is enabled and `--base` was omitted | Run `axiomlet check --base <ref>`. Working-tree and `--staged` checks emit an explicit finding that `--base` is required. |

## CI

| Symptom | Likely cause | What to try |
| --- | --- | --- |
| Action / CLI version skew | Unpinned `latest` | Pin Action ref and `version: "0.4.2"` together. |
| Default-branch push passes with 0 files | `--base origin/<default-branch>` after the tip moved | Run on `pull_request`, or compare to a previous SHA. See [ci/github-actions.md](./ci/github-actions.md). The GitLab template uses `CI_COMMIT_BEFORE_SHA` and fails closed on an empty default-branch range. |
| Annotations missing on PR | Format printed but workflow did not post | Use `--format annotations` in a step that runs on `pull_request` ([ci/github-actions.md](./ci/github-actions.md)). |
| Baseline not quieting | Identity mismatch (message/path/line) | Refresh with `axiomlet baseline update`; renames do not inherit unrelated identities ([baselines.md](./baselines.md)). |

## Remaining limits

These behaviors are current and intentional. They are not bugs to work around with a silent pass.

- Full rustc resolution and libclang/LLVM compile graphs are out of scope. Rust may run offline `cargo metadata`. C/C++ may read `compile_commands.json` include paths. See [supported-languages.md](./supported-languages.md).
- tsconfig `extends` files that resolve outside the repository are skipped.
- `--config` paths outside the repository still read from disk, including on `--staged` and `--base`. In-repo `--config` files load from the trusted snapshot on those modes.
- Absolute pack and plugin paths remain allowed on working-tree checks. `--staged` and `--base` reject absolute paths outside the repository.

## Debugging tips

```bash
npx axiomlet check --format json
npx axiomlet architecture --format json
npx axiomlet check --severity info
```

JSON and architecture output show analyzers diagnostics and import edges without guessing. Still read-only: Axiomlet will not edit your tree.
