import type { Rule } from "../core/types.js";
import { architectureBoundariesRule } from "./architecture-boundaries.js";
import { noCircularDependenciesRule } from "./no-circular-dependencies.js";
import { noForbiddenImportsRule } from "./no-forbidden-imports.js";
import { protectedPathsRule } from "./protected-paths.js";
import { requireTestsForChangesRule } from "./require-tests-for-changes.js";

const BUILTIN_RULES: Rule[] = [
  noForbiddenImportsRule,
  architectureBoundariesRule,
  protectedPathsRule,
  requireTestsForChangesRule,
  noCircularDependenciesRule,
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
  requireTestsForChangesRule,
  noCircularDependenciesRule,
};
