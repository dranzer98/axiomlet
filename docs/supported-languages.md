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
| Rust | `.rs` | Rust analyzer (syntax-aware `use` / `mod` / `extern crate`) |
| C / C++ | `.c`, `.cc`, `.cpp`, `.cxx`, `.h`, `.hh`, `.hpp`, `.hxx` | C++ analyzer (`#include` / `#include_next`) |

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

### Rust (level 1: syntax-aware)

- `use` / `pub use` paths, including nested braced groups
- `mod` / `pub mod` declarations and same-item `#[path = "…"]` attributes
- Legacy `extern crate`
- Path-module candidates: `mod foo;` maps to `foo.rs` / `foo/mod.rs` (existence checked via the snapshot)
- Items gated by `#[cfg(…)]` are skipped conservatively
- **Not** full rustc resolution, Cargo registry graphs, macro-generated modules, or edition-accurate rename resolution. Offline only; Cargo/LLVM are not required.

### C / C++ (level 1: syntax-aware)

- Quoted and angle `#include` / `#include_next` outside limited `#if 0` disabled regions
- Quoted includes resolve to a relative path when that file exists in the snapshot
- Angle / system includes stay unresolved unless include paths are configured (`languages.cpp.includePaths`) or an offline `languages.cpp.compileCommands` file supplies `-I` / `-isystem` directories
- **Not** full preprocessor correctness, modules, or libclang/LLVM-backed compile graphs. Offline only; no mandatory compiler toolchain.

Filesystem / Git rules (`protected-paths`, `required-tests`, `required-files`, `required-migrations`, `file-scope`, `ownership`, `naming-conventions`, `changelog-required`, `documentation-required`) apply to **any** changed path, regardless of language. Import-graph rules (`architecture-boundaries`, `package-boundaries`, `dependency-allowlist`, `no-forbidden-imports`, `no-circular-dependencies`) use analyzer resolution. `commit-message` inspects commit subjects for `--base` ranges rather than file contents.

## Not yet supported

Analyzers are not implemented for:

- PHP, Ruby, Kotlin, Swift, and others listed as future targets in the engineering plan

Language-specific forms outside the extractors above (for example full Maven/Gradle, `go.mod`, or Cargo workspace member discovery beyond syntax-level module paths) are best-effort only.

## Adding a language (overview)

1. Implement import extraction and register via `createLanguageAnalyzer` (or a custom `LanguageAnalyzer`) under `src/analyzers/<language>/`.
2. Register it in the analyzer registry and language detection.
3. Add fixtures and tests under `tests/analyzers/`.
4. Document the language here.

No rewrite of the core engine should be required for a well-behaved analyzer.
