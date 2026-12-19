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
- TypeScript/JavaScript path aliases from nearest (or configured) `tsconfig.json` / `jsconfig.json` `compilerOptions.paths`. `--staged` and `--base` read those files from the analysis snapshot (index or `HEAD`), including in-repo relative `extends`. Package `extends` targets resolve from local `node_modules` JSON on disk (read-only; package code is not executed). A tsconfig `extends` target that resolves outside the repository is skipped. Path maps from that outside file are not applied.
- Re-exports (`export ... from`) including indirect dependencies through barrel files
- Literal dynamic loads: `import("...")` and `require("...")` (non-literal specifiers are ignored)
- Type-only imports (`import type`, `export type`, and all-inline `type` bindings), marked so rules can ignore them by default
- Source locations (line/column) for import statements
- Diagnostics when a file cannot be parsed (reported; not treated as "clean")

### Python

- `import a.b` and multi-name `import` lists
- `from a.b import ...` and relative `from .` / `from ..` forms
- Relative imports resolve to repository-relative module paths; absolute modules use best-effort package-path mapping

### Go

- Single-line `import "..."` and parenthesized import blocks
- Relative `./` / `../` import paths resolve when present; a package directory maps to a concrete `.go` file in that directory so layer globs such as `src/infra/**` match. Other import paths stay as package specifiers

### Java

- `import` and `import static` (including `.*` wildcards)
- Non-wildcard type imports map to `.java` paths under common source roots (`src/main/java`, `src`, ...), preferring the first candidate that exists in the analysis snapshot

### C#

- `using` and `using static` namespace/type directives
- Type-like usings (final segment capitalized) map to `.cs` paths under common source roots, preferring the first candidate that exists in the analysis snapshot
- Namespace-only usings such as `using Infra;` resolve when the namespace maps to project source: a matching `.cs` file or a `.cs` file under the namespace directory (`Infra/`, `src/Infra/`, `src/main/csharp/Infra/`). Import-graph rules can then see that edge. BCL usings stay unresolved unless matching source exists in the snapshot. This is not a full C# compiler.

### Rust (level 1 syntax-aware; level 2 optional Cargo)

- `use` / `pub use` paths, including nested braced groups
- `mod` / `pub mod` declarations and same-item `#[path = "..."]` attributes
- Legacy `extern crate`
- Path-module candidates: `mod foo;` maps to `foo.rs` / `foo/mod.rs` (existence checked via the snapshot)
- Items gated by `#[cfg(...)]` are skipped conservatively
- **Level 2 (optional, offline):** when Cargo is on `PATH`, Axiomlet may run `cargo metadata --no-deps --offline` to map workspace/package names to lib roots and resolve `crate::...` / path-dep `use other_crate::...` edges. Disable with `languages.rust.cargoMetadata: false`. Working-tree checks run Cargo in the repository. `--staged` / `--base` checks materialize the analysis snapshot into a temp directory and run Cargo there, so dirty working-tree crates are ignored. If Cargo is missing, metadata fails, or the snapshot cannot be materialized, analysis falls back to level 1 and emits a warning diagnostic.
- **Not** full rustc resolution, Cargo registry downloads, macro-generated modules, or edition-accurate rename resolution. Never downloads crates. rustc is not invoked.

### C / C++ (level 1 syntax-aware; level 2 compile database)

- Quoted and angle `#include` / `#include_next` outside limited `#if 0` disabled regions
- Quoted includes resolve next to the source file when that path exists; configured include directories are searched afterward
- **Level 2 (optional, offline):** angle includes resolve via `languages.cpp.includePaths` and/or `-I` / `-isystem` / `-iquote` directories from `compile_commands.json`. Entries match by exact or suffix path (not basename alone). Set `languages.cpp.compileCommands` to an explicit repo-relative path, or place `compile_commands.json` at the repository root for auto-discovery. Missing/invalid configured databases produce warning diagnostics.
- **Not** full preprocessor correctness, modules, or libclang/LLVM-backed compile graphs. libclang is not invoked. Offline only; no mandatory compiler toolchain.

Filesystem / Git rules (`protected-paths`, `required-tests`, `required-files`, `required-migrations`, `file-scope`, `ownership`, `naming-conventions`, `changelog-required`, `documentation-required`) apply to **any** changed path, regardless of language. Import-graph rules (`architecture-boundaries`, `package-boundaries`, `dependency-allowlist`, `no-forbidden-imports`, `no-circular-dependencies`) use analyzer resolution. `commit-message` inspects commit subjects for `--base` ranges rather than file contents. When the rule is enabled without `--base`, the check emits an explicit finding that `--base` is required.

## Not yet supported

Analyzers are not implemented for:

- PHP, Ruby, Kotlin, Swift, and others listed as future targets in the engineering plan

Language-specific forms outside the extractors above (for example full Maven/Gradle or `go.mod` graphs) are best-effort only. Rust Cargo registry resolution and C++ full preprocessor/module maps remain out of scope.

## Adding a language (overview)

1. Implement import extraction and register via `createLanguageAnalyzer` (or a custom `LanguageAnalyzer`) under `src/analyzers/<language>/`.
2. Register it in the analyzer registry and language detection.
3. Add fixtures and tests under `tests/analyzers/`.
4. Document the language here.

No rewrite of the core engine should be required for a well-behaved analyzer.
