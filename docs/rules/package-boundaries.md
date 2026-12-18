# `package-boundaries`

**Default severity:** `error`

Define allowed dependency directions between repository packages (path-glob groups). Same matching and re-export attribution as `architecture-boundaries`. Findings always attach a `dependencyPath` hop list when a resolved edge is known; messages note re-export vs transitive reach. Use `checkTransitive: true` to also flag disallowed packages reachable through intermediate imports (not only direct / barrel edges).

### Options

| Key | Type | Required | Description |
| --- | --- | --- | --- |
| `packages` | `array` | no* | Explicit package definitions |
| `discover` | `array` | no* | Workspace-style directory discovery (see below) |
| `ignoreTypeOnly` | `boolean` | no | When `true` (default), skip type-only imports |
| `checkTransitive` | `boolean` | no | When `true`, BFS the import graph for reachable disallowed packages (default `false`) |

\*Provide `packages`, `discover`, or both.

Each package:

| Key | Type | Required | Description |
| --- | --- | --- | --- |
| `name` | `string` | yes | Package id referenced by `mayImport` |
| `paths` | `string[]` | no* | Globs for files belonging to the package |
| `root` | `string` | no* | Package directory; expands to `[root, root/**]` when `paths` is omitted |
| `mayImport` | `string[]` | yes | Package names this package may depend on |

\*Each package needs `paths` or `root` (when both are set, `paths` wins).

### Discover (workspace layouts)

Use `discover` for npm/pnpm/yarn-style trees without listing every package by hand. Supported root globs end with a single `/*` segment: `packages/*`, `apps/*`, `libs/*`, `services/*`, or nested forms such as `packages/tools/*`.

| Key | Type | Required | Description |
| --- | --- | --- | --- |
| `roots` | `string[]` | yes | Directory globs to expand |
| `nameFrom` | `directory` \| `packageJson` | no | Package id source (default `directory` basename; `packageJson` reads `package.json` `name` when present) |
| `mayImportSelf` | `boolean` | no | When `true` (default), each discovered package may import itself |
| `mayImport` | `string[]` | no | Extra mayImport targets applied to every discovered package |
| `allowAllDiscovered` | `boolean` | no | When `true`, every package from that discover entry may import every other in the same entry |

Explicit `packages` override discover entries on the same `name`. `node_modules` and dot-directories are skipped.

### Example (explicit)

```yaml
package-boundaries:
  severity: error
  options:
    packages:
      - name: app
        root: packages/app
        mayImport:
          - app
          - lib
      - name: lib
        root: packages/lib
        mayImport:
          - lib
```

### Example (discover apps + packages)

```yaml
package-boundaries:
  severity: error
  options:
    checkTransitive: true
    discover:
      - roots:
          - "packages/*"
          - "apps/*"
        nameFrom: packageJson
        mayImportSelf: true
        mayImport:
          - lib
    packages:
      - name: lib
        root: packages/lib
        mayImport:
          - lib
```

---
