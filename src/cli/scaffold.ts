/**
 * Starter `.axiomlet.yml` content (CURSOR_PLAN §8 example, ready to edit).
 * Kept as a static string so comments and key order stay deterministic.
 */
export const STARTER_AXIOMLET_YML = `# Axiomlet engineering policy configuration
# Docs: https://github.com/dranzer98/axiomlet/blob/main/docs/configuration.md
# Rules: run \`axiomlet rules\` or see docs/rules.md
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
