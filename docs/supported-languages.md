# Supported languages

Axiomlet’s **policy engine is language-agnostic**. Language-specific work lives in analyzers that produce normalized import and location data for rules.

## MVP (shipped)

| Language | Extensions | Analyzer |
| --- | --- | --- |
| TypeScript | `.ts`, `.tsx` | TypeScript analyzer (TypeScript compiler API) |
| JavaScript | `.js`, `.jsx` | JavaScript analyzer |

Supported today for **import extraction** and **architecture / forbidden-import** rules that depend on imports:

- Relative and package imports as written in source
- TypeScript/JavaScript path aliases from nearest (or configured) `tsconfig.json` / `jsconfig.json` `compilerOptions.paths`
- Re-exports (`export … from`) including indirect dependencies through barrel files
- Literal dynamic loads: `import("…")` and `require("…")` (non-literal specifiers are ignored)
- Type-only imports (`import type`, `export type`, and all-inline `type` bindings), marked so rules can ignore them by default
- Source locations (line/column) for import statements
- Diagnostics when a file cannot be parsed (reported; not treated as “clean”)

Filesystem / Git rules (`protected-paths`, `required-tests`, `file-scope`) apply to **any** changed path, regardless of language.

## Not yet supported

Analyzers are not implemented for:

- Python, Go, Java, C#, Rust, PHP, Ruby, Kotlin, Swift, and others listed as future targets in the engineering plan

Until those analyzers exist, import-based rules will not evaluate those languages. Path-based rules still apply.

## Adding a language (overview)

1. Implement the `LanguageAnalyzer` interface under `src/analyzers/<language>/`.
2. Register it in the analyzer registry and language detection.
3. Add fixtures and tests under `tests/analyzers/`.
4. Document the language here.

No rewrite of the core engine should be required for a well-behaved analyzer.
