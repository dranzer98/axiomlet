/**
 * Builtin policy rules and registry.
 */

export type { Rule } from "../core/types.js";
export {
  listBuiltinRules,
  getBuiltinRule,
  noForbiddenImportsRule,
  architectureBoundariesRule,
  protectedPathsRule,
  requireTestsForChangesRule,
  noCircularDependenciesRule,
} from "./registry.js";
export type { NoForbiddenImportsOptions } from "./no-forbidden-imports.js";
export type {
  ArchitectureBoundariesOptions,
  ArchitectureLayer,
} from "./architecture-boundaries.js";
export type { ProtectedPathsOptions } from "./protected-paths.js";
export type { RequireTestsForChangesOptions, TestMapping } from "./require-tests-for-changes.js";
export type { NoCircularDependenciesOptions } from "./no-circular-dependencies.js";
