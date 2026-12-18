# `architecture-boundaries`

**Default severity:** `error`

Define allowed dependency directions between repository layers. Uses language-analyzer import resolution for TypeScript/JavaScript.

Relative imports and tsconfig/jsconfig path aliases are matched against layer path globs. TypeScript ESM specifier paths (for example `./foo.js` resolving while the file is `foo.ts`) are normalized so extension-filtered globs like `src/**/*.ts` still apply. Indirect dependencies through barrel re-exports (`export ... from`) are attributed to the importing file. Findings use dependency-path explanations (`direct`, `re-export`, or `transitive`) with hop lists on `Finding.dependencyPath`. Package imports without a resolved path (for example `@nestjs/common` when it is not a path alias) are not attributed to a layer.

### Options

| Key | Type | Required | Description |
| --- | --- | --- | --- |
| `layers` | `array` | yes | Non-empty list of layer definitions |
| `ignoreTypeOnly` | `boolean` | no | When `true` (default), skip type-only imports so type-only cross-layer edges are not violations |
| `checkTransitive` | `boolean` | no | When `true`, BFS the import graph for reachable disallowed layers (default `false`) |

Each layer:

| Key | Type | Required | Description |
| --- | --- | --- | --- |
| `name` | `string` | yes | Layer id referenced by `mayImport` |
| `paths` | `string[]` | yes | Globs for files belonging to the layer |
| `mayImport` | `string[]` | yes | Layer names this layer may depend on (typically including itself) |

### Example

```yaml
architecture-boundaries:
  severity: error
  options:
    layers:
      - name: domain
        paths:
          - "src/domain/**"
        mayImport:
          - domain
      - name: application
        paths:
          - "src/application/**"
        mayImport:
          - domain
          - application
```

A domain file that imports infrastructure is reported as a violation.

---
