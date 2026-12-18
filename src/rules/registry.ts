import type { Rule } from "../core/types.js";
import { apiDocumentationRule } from "./api-documentation.js";
import { architectureBoundariesRule } from "./architecture-boundaries.js";
import { changelogRequiredRule } from "./changelog-required.js";
import { commitMessageRule } from "./commit-message.js";
import { configConsistencyRule } from "./config-consistency.js";
import { dependencyAllowlistRule } from "./dependency-allowlist.js";
import { documentationRequiredRule } from "./documentation-required.js";
import { envConsistencyRule } from "./env-consistency.js";
import { fileScopeRule } from "./file-scope.js";
import { generatedFilesRule } from "./generated-files.js";
import { namingConventionsRule } from "./naming-conventions.js";
import { noCircularDependenciesRule } from "./no-circular-dependencies.js";
import { noForbiddenImportsRule } from "./no-forbidden-imports.js";
import { ownershipRule } from "./ownership.js";
import { packageBoundariesRule } from "./package-boundaries.js";
import { protectedPathsRule } from "./protected-paths.js";
import { requiredFilesRule } from "./required-files.js";
import { requiredMigrationsRule } from "./required-migrations.js";
import { requiredTestsRule } from "./required-tests.js";

const BUILTIN_RULES: Rule[] = [
  noForbiddenImportsRule,
  architectureBoundariesRule,
  protectedPathsRule,
  requiredTestsRule,
  fileScopeRule,
  dependencyAllowlistRule,
  noCircularDependenciesRule,
  requiredFilesRule,
  ownershipRule,
  namingConventionsRule,
  changelogRequiredRule,
  documentationRequiredRule,
  requiredMigrationsRule,
  commitMessageRule,
  packageBoundariesRule,
  generatedFilesRule,
  apiDocumentationRule,
  envConsistencyRule,
  configConsistencyRule,
].sort((a, b) => a.id.localeCompare(b.id));

const BY_ID = new Map(BUILTIN_RULES.map((rule) => [rule.id, rule]));

export function listBuiltinRules(): Rule[] {
  return [...BUILTIN_RULES];
}

export function getBuiltinRule(ruleId: string): Rule | undefined {
  return BY_ID.get(ruleId);
}

export {
  noForbiddenImportsRule,
  architectureBoundariesRule,
  protectedPathsRule,
  requiredTestsRule,
  fileScopeRule,
  dependencyAllowlistRule,
  noCircularDependenciesRule,
  requiredFilesRule,
  ownershipRule,
  namingConventionsRule,
  changelogRequiredRule,
  documentationRequiredRule,
  requiredMigrationsRule,
  commitMessageRule,
  packageBoundariesRule,
  generatedFilesRule,
  apiDocumentationRule,
  envConsistencyRule,
  configConsistencyRule,
};
