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
  requiredTestsRule,
  fileScopeRule,
} from "./registry.js";
export type { NoForbiddenImportsOptions } from "./no-forbidden-imports.js";
export type {
  ArchitectureBoundariesOptions,
  ArchitectureLayer,
} from "./architecture-boundaries.js";
export type { ProtectedPathsOptions } from "./protected-paths.js";
export type { RequiredTestsOptions, TestMapping } from "./required-tests.js";
export type { FileScopeOptions } from "./file-scope.js";
