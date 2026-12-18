# Supported languages

Axiomlet's **policy engine is language-agnostic**. Language-specific work lives in analyzers that produce normalized import and location data for rules.

## Supported for import analysis

| Language | Extensions | Analyzer |
| --- | --- | --- |
| TypeScript | `.ts`, `.tsx` | TypeScript analyzer (TypeScript compiler API) |
| JavaScript | `.js`, `.jsx` | JavaScript analyzer |
| Python | `.py` | Python analyzer (static import / from-import extraction) |
| Go | `.go` | Go analyzer (import paths and import blocks) |
| Java | `.java` | Java analyzer (`import` / `import static`) |
| C# | `.cs` | C# analyzer (`using` / `using static`) |

Supported today for **import extraction** and import-aware rules (`architecture-boundaries`, `no-forbidden-imports`, `dependency-allowlist`, `no-circular-dependencies`) that depend on imports:

### TypeScript / JavaScript

- Relative and package imports as written in source
- TypeScript/JavaScript path aliases from nearest (or configured) `tsconfig.json` / `jsconfig.json` `compilerOptions.paths`
- Re-exports (`export … from`) including indirect dependencies through barrel files
- Literal dynamic loads: `import("…")` and `require("…")` (non-literal specifiers are ignored)
- Type-only imports (`import type`, `export type`, and all-inline `type` bindings), marked so rules can ignore them by default
- Source locations (line/column) for import statements
- Diagnostics when a file cannot be parsed (reported; not treated as "clean")

### Python

- `import a.b` and multi-name `import` lists
- `from a.b import …` and relative `from .` / `from ..` forms
- Relative imports resolve to repository-relative module paths; absolute modules use best-effort package-path mapping

### Go

- Single-line `import "…"` and parenthesized import blocks
- Relative `./` / `../` import paths resolve when present; other import paths stay as package specifiers

### Java

- `import` and `import static` (including `.*` wildcards)
- Non-wildcard type imports map to `.java` paths under common source roots (`src/main/java`, `src`, …)

### C#

- `using` and `using static` namespace/type directives
- Type-like usings (final segment capitalized) map to `.cs` paths under common source roots

Filesystem / Git rules (`protected-paths`, `required-tests`, `required-files`, `required-migrations`, `file-scope`, `ownership`, `naming-conventions`, `changelog-required`, `documentation-required`) apply to **any** changed path, regardless of language. Import-graph rules (`architecture-boundaries`, `package-boundaries`, `dependency-allowlist`, `no-forbidden-imports`, `no-circular-dependencies`) use analyzer resolution. `commit-message` inspects commit subjects for `--base` ranges rather than file contents.

## Not yet supported

Analyzers are not implemented for:

- Rust, C++, PHP, Ruby, Kotlin, Swift, and others listed as future targets in the engineering plan

Rust and C++ require project-aware resolution beyond naive pattern matching. Axiomlet will not claim them as supported until syntax-aware extractors (and optional offline project metadata) ship with fixtures. See the engineering design note for the planned analysis levels.

Language-specific forms outside the extractors above (for example full Maven/Gradle or `go.mod` module resolution) are best-effort only.

## Adding a language (overview)

1. Implement import extraction and register via `createLanguageAnalyzer` (or a custom `LanguageAnalyzer`) under `src/analyzers/<language>/`.
2. Register it in the analyzer registry and language detection.
3. Add fixtures and tests under `tests/analyzers/`.
4. Document the language here.

No rewrite of the core engine should be required for a well-behaved analyzer.
