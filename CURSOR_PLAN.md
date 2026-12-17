# Axiomlet — Master Engineering Prompt

You are the lead engineer responsible for building **Axiomlet**, an open-source, deterministic engineering policy checker.

Your responsibility is to build a reliable, production-quality developer tool with a clean architecture, excellent developer experience, comprehensive tests, and a clear path toward multi-language support.

Read this entire document before implementing anything.

---

# 1. Product Vision

**Name:** Axiomlet

**Tagline:** Engineering rules. Enforced deterministically.

**Description:**

Axiomlet is an open-source, local-first engineering policy checker that validates code changes against explicit engineering rules defined by a repository.

It helps engineering teams prevent:

- Architectural drift
- Forbidden dependencies and imports
- Violations of module boundaries
- Unexpected changes to protected files
- Missing or unexpected test coverage
- Violations of repository-specific engineering conventions

Axiomlet should complement tools such as ESLint, Semgrep, SonarQube, and existing test frameworks. It must not attempt to replace them.

The central product principle is:

**Teams define their engineering rules. Axiomlet enforces them consistently.**

# 2. Product Principles

All engineering decisions must follow these principles:

1. Deterministic: identical repository state and configuration must produce identical results.
2. Local-first: the core engine must work without network access.
3. No LLM dependency: the MVP must not require an AI model or external API.
4. Language-agnostic core: policy evaluation must not depend on a particular programming language.
5. Explainable: every violation must explain which rule was violated, where, and why.
6. Low false positives: enforce explicit policies rather than speculative judgments.
7. Read-only: never automatically modify source files.
8. Incremental: analyze changed files where possible.
9. Extensible: additional languages and rules must be straightforward to implement.
10. Maintainable: prefer simple, understandable architecture over unnecessary abstractions.

# 3. Target Users

Axiomlet is intended for:

- Individual developers
- Open-source maintainers
- Engineering teams
- Teams maintaining large repositories
- Teams with modular or layered architectures
- Teams using AI coding assistants that need consistent engineering constraints

# 4. Multi-Language Strategy

This is an important architectural requirement.

**Axiomlet must be language-agnostic at its core.**

Do not build the policy engine specifically around TypeScript.

Instead, implement a shared core and language-specific analyzers.

## Initial language support

MVP:
- TypeScript
- TSX
- JavaScript
- JSX

Future:
- Python
- Go
- Java
- C#
- Rust
- PHP
- Ruby
- Kotlin
- Swift

Do not implement every language in the MVP.

However, the architecture must make adding another language possible without rewriting the core engine.

## Shared rules versus language-specific rules

Shared filesystem and Git rules should work regardless of programming language:

- Protected paths
- File-scope policies
- Required test file mappings
- Changed-file detection
- Repository-level policies

Language-specific analyzers should handle:

- Import resolution
- Dependency relationships
- Module boundaries
- Language-specific syntax
- Static structural analysis

Define a stable analyzer interface so each language analyzer can produce normalized data consumed by the common policy engine.

Do not force all languages into TypeScript-specific abstractions.

# 5. Technical Stack

Use:

- TypeScript
- Node.js
- pnpm
- Vitest
- ESLint
- Prettier
- YAML configuration
- A suitable CLI framework only if necessary
- TypeScript compiler API or another suitable parser for TypeScript and JavaScript analysis

Use strict TypeScript settings.

Prefer minimal dependencies.

Keep the package modular and suitable for publication to npm.

The core engine must not require a running GitHub connection or any external service.

# 6. Architecture

Use a modular architecture with these logical components.

## A. CLI

Responsibilities:
- Parse commands and arguments
- Validate CLI inputs
- Invoke application services
- Display results
- Return meaningful exit codes

Initial commands:

- `axiomlet init`
- `axiomlet check`
- `axiomlet check --staged`
- `axiomlet check --base <ref>`
- `axiomlet rules`
- `axiomlet --version`
- `axiomlet --help`

## B. Configuration

Responsibilities:
- Load `.axiomlet.yml`
- Validate configuration
- Normalize configuration
- Apply defaults
- Report helpful configuration errors

Support:
- Rule IDs
- Rule severity
- Rule options
- Include patterns
- Exclude patterns
- Language-specific settings

## C. Git Integration

Responsibilities:
- Identify changed files
- Identify staged changes
- Compare against a specified base reference
- Handle deleted files
- Handle renamed files
- Handle paths containing spaces

Never modify the user's working tree.

## D. Core Engine

Responsibilities:
- Coordinate analysis
- Apply policies
- Normalize findings
- Handle severity
- Produce stable results

The core must be independent of CLI implementation details.

## E. Language Analyzers

Define a common analyzer interface.

Each analyzer should be responsible for extracting language-specific information, such as:

- Imports
- Module dependencies
- Source locations
- Relevant syntax relationships

The first implementation should support TypeScript and JavaScript.

Keep language detection separate from policy evaluation.

## F. Rules

Rules must be modular and independently testable.

Each rule should implement a common interface and declare:

- Unique identifier
- Description
- Default severity
- Configuration validation
- Evaluation logic
- Structured findings

## G. Reporters

Support:
- Human-readable terminal output
- JSON output
- Summary counts
- Stable ordering

Keep reporters independent of rule implementations.

# 7. MVP Rules

Implement these five initial rules.

## Rule 1: no-forbidden-imports

Prevent importing configured prohibited modules or dependency paths.

Example:
A domain layer must not import infrastructure modules.

## Rule 2: architecture-boundaries

Define allowed dependency directions between repository layers.

Example:
- Domain may import domain.
- Application may import application and domain.
- Infrastructure may import infrastructure, application, and domain.

The rule should understand imports through the language analyzer.

## Rule 3: protected-paths

Detect modifications to protected files or directories.

Support configurable severity.

## Rule 4: required-tests

Require corresponding test files when configured source files change.

Allow configurable source-to-test mappings.

Do not assume one universal test naming convention.

## Rule 5: file-scope

Restrict which paths may change according to configured policies.

All rules must be deterministic and include comprehensive tests.

# 8. Configuration Design

Use `.axiomlet.yml` as the repository configuration file.

Start with this example and refine it where necessary.

```yaml
version: 1

rules:
  no-forbidden-imports:
    severity: error
    options:
      forbidden:
        - "@app/infrastructure/*"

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

        - name: infrastructure
          paths:
            - "src/infrastructure/**"
          mayImport:
            - domain
            - application
            - infrastructure

  protected-paths:
    severity: warning
    options:
      paths:
        - "src/generated/**"

  required-tests:
    severity: error
    options:
      mappings:
        - source: "src/**/*.ts"
          test: "tests/**/*.test.ts"
```

The configuration must be:
- Easy to read
- Easy to understand
- Versioned
- Validated
- Extensible

Provide useful error messages for invalid configuration.

Do not introduce a complex configuration language.

# 9. Finding Format

Each finding should contain:

- Rule ID
- Severity
- File path
- Line number, if available
- Column number, if available
- Human-readable message
- Optional suggested remediation

Severity levels:

- error
- warning
- info

Ensure findings are consistently ordered.

# 10. CLI Behavior

The CLI must feel professional and predictable.

Suggested exit codes:

- `0`: No policy violations.
- `1`: Policy violations found.
- `2`: Configuration or execution error.

Support:

- Human-readable output by default
- Machine-readable JSON output
- Severity filtering
- Clear summaries
- Helpful error messages

The CLI must work from a repository root.

# 11. Testing Strategy

Testing is a first-class requirement.

Include:

- Unit tests for every rule
- Configuration validation tests
- Analyzer tests
- Git integration tests using temporary repositories
- CLI integration tests
- JSON reporter tests
- Fixture repositories
- Edge cases involving renamed and deleted files
- Paths containing spaces
- Missing configuration
- Invalid configuration

Every new rule must include tests.

Every analyzer must have language-specific fixtures.

Do not mark a feature complete until its tests pass.

# 12. Security and Reliability

Axiomlet must:

- Never execute repository source code during analysis.
- Never modify source files.
- Never upload repository contents.
- Never require credentials.
- Avoid unsafe shell command construction.
- Handle malformed configuration safely.
- Avoid uncontrolled filesystem traversal.
- Respect Git repository boundaries.
- Handle symlinks and unusual paths safely.
- Provide predictable behavior when a file cannot be parsed.

If a file cannot be analyzed, report an appropriate diagnostic rather than silently treating it as valid.

# 13. Non-Goals for MVP

Do not implement:

- AI-powered code review
- LLM-based architecture inference
- Automatic source-code modification
- Agent orchestration
- Hosted dashboards
- SaaS functionality
- Remote policy services
- Complex plugin marketplace
- Every programming language
- Automatic enforcement of inferred rules

Future architecture discovery may suggest policies, but maintainers must explicitly approve them before enforcement.

# 14. Repository Structure

Use a structure similar to:

```text
axiomlet/
├── .github/
│   ├── workflows/
│   │   └── ci.yml
│   ├── ISSUE_TEMPLATE/
│   └── PULL_REQUEST_TEMPLATE.md
├── docs/
│   ├── concepts.md
│   ├── configuration.md
│   ├── rules.md
│   └── supported-languages.md
├── examples/
│   └── basic-project/
├── src/
│   ├── cli/
│   ├── config/
│   ├── core/
│   ├── git/
│   ├── analyzers/
│   │   ├── typescript/
│   │   └── javascript/
│   ├── rules/
│   ├── reporters/
│   └── index.ts
├── tests/
│   ├── fixtures/
│   ├── rules/
│   ├── analyzers/
│   └── integration/
├── README.md
├── CONTRIBUTING.md
├── CODE_OF_CONDUCT.md
├── LICENSE
├── CURSOR_PLAN.md
├── package.json
├── pnpm-lock.yaml
├── tsconfig.json
└── vitest.config.ts
```

You may refine the structure if there is a strong technical reason.

Avoid unnecessary files and abstraction layers.

# 15. Development Milestones

Work incrementally.

## Milestone 1 — Foundation

- Initialize the project.
- Set up TypeScript and pnpm.
- Configure Vitest, ESLint, and Prettier.
- Configure strict TypeScript.
- Create the initial package metadata.
- Create CLI entry point.
- Define core interfaces.
- Create analyzer interface.
- Add basic CLI commands.
- Add GitHub Actions CI.

## Milestone 2 — Configuration and Git

- Implement `.axiomlet.yml` loading.
- Implement configuration validation.
- Implement Git change detection.
- Support staged changes and base references.
- Add integration tests.

## Milestone 3 — Language Analysis

- Implement TypeScript analyzer.
- Implement JavaScript analyzer.
- Extract imports and source locations.
- Normalize analyzer output.
- Add language-specific tests.

## Milestone 4 — Policy Rules

- Implement all five initial rules.
- Connect rules to the core engine.
- Add comprehensive fixtures.
- Ensure deterministic findings.

## Milestone 5 — Reporting and Usability

- Implement terminal reporter.
- Implement JSON reporter.
- Add severity filtering.
- Add `axiomlet init`.
- Improve help and error messages.

## Milestone 6 — Release Preparation

- Complete documentation.
- Add example project.
- Verify clean installation.
- Verify package build.
- Verify CLI execution.
- Verify CI integration.
- Prepare initial release.

# 16. Documentation Requirements

Create clear documentation for:

- What Axiomlet is
- Why it exists
- Installation
- Quick start
- Configuration
- Supported languages
- Available rules
- CLI commands
- CI integration
- Contributing

The README should have a compelling, concise introduction and a practical example.

Do not make claims about unsupported capabilities.

# 17. GitHub and Open-Source Standards

Prepare the project for a public open-source repository.

Use the MIT license.

Include:
- README
- CONTRIBUTING
- CODE_OF_CONDUCT
- Issue templates
- Pull request template
- GitHub Actions CI
- Appropriate package metadata

Use semantic versioning.

Do not publish to npm until the package has passed the release checklist.

# 18. Cursor Working Instructions

This section is mandatory.

Do not attempt to build the entire product in one pass.

First inspect the existing repository.

Then present:

1. Proposed architecture.
2. Initial file structure.
3. Important technical decisions.
4. Dependencies you plan to use.
5. Implementation steps for Milestone 1.

Wait for approval before implementation if the repository has significant existing work or if a decision would materially affect the architecture.

Otherwise, implement Milestone 1 only.

After completing Milestone 1:

- Run tests.
- Run type checking.
- Run linting.
- Run build.
- Fix all failures.
- Summarize files changed.
- Explain architectural decisions.
- List remaining limitations.

Do not begin Milestone 2 until Milestone 1 has been reviewed.

For each subsequent milestone, follow the same process.

Do not:
- Skip tests.
- Claim unimplemented functionality exists.
- Introduce unnecessary dependencies.
- Hardcode repository-specific assumptions.
- Couple the core engine to TypeScript.
- Add AI features without explicit approval.
- Silently ignore analysis failures.

Prioritize correctness, maintainability, deterministic behavior, and a good developer experience.

# 19. Definition of Success

The MVP is successful when a developer can:

1. Install Axiomlet.
2. Initialize it in a repository.
3. Define explicit engineering policies.
4. Run checks against staged or base-branch changes.
5. Detect architecture violations.
6. Detect forbidden imports.
7. Detect protected path modifications.
8. Validate test-file expectations.
9. Receive understandable terminal findings.
10. Export JSON findings.
11. Run Axiomlet in GitHub Actions.
12. Get the same results from the same repository state and configuration.

The final goal is to make Axiomlet a trusted, lightweight engineering policy layer that works across programming languages and development workflows.

**Build a small, reliable product first. Expand only when the foundation is solid.**
