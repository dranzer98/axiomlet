/**
 * Starter `.axiomlet.yml` content (CURSOR_PLAN §8 example, ready to edit).
 * Kept as a static string so comments and key order stay deterministic.
 */
export const STARTER_AXIOMLET_YML = `# Axiomlet engineering policy configuration
# Docs: see CURSOR_PLAN.md §8 and \`axiomlet rules\`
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
`;
