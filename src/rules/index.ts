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
} from "./registry.js";
export type { NoForbiddenImportsOptions } from "./no-forbidden-imports.js";
export type {
  ArchitectureBoundariesOptions,
  ArchitectureLayer,
} from "./architecture-boundaries.js";
export type { ProtectedPathsOptions } from "./protected-paths.js";
export type { RequiredTestsOptions, TestMapping } from "./required-tests.js";
export type { FileScopeOptions } from "./file-scope.js";
export type { DependencyAllowlistOptions } from "./dependency-allowlist.js";
export type { NoCircularDependenciesOptions } from "./no-circular-dependencies.js";
export type { RequiredFilesOptions, FileRequirement } from "./required-files.js";
export type { OwnershipOptions, OwnershipEntry } from "./ownership.js";
export type {
  NamingConventionsOptions,
  NamingConventionRule,
  NamingStyle,
} from "./naming-conventions.js";
export type { ChangelogRequiredOptions } from "./changelog-required.js";
export type {
  DocumentationRequiredOptions,
  DocumentationRequirement,
} from "./documentation-required.js";
export type { RequiredMigrationsOptions, MigrationMapping } from "./required-migrations.js";
export type { CompanionMode } from "./companion-modes.js";
export { COMPANION_MODES } from "./companion-modes.js";
export type { CommitMessageOptions } from "./commit-message.js";
export { COMMIT_MESSAGE_FINDING_PATH } from "./commit-message.js";
export type {
  PackageBoundariesOptions,
  ArchitecturePackage,
  PackageDiscoverSpec,
  PackageNameFrom,
} from "./package-boundaries.js";
export type { GeneratedFilesOptions, GeneratedFileGroup } from "./generated-files.js";
export {
  GENERATED_STAMP_VERSION,
  GENERATED_STAMP_HEADER,
  computeGeneratedStampContents,
  buildGeneratedStampPayload,
  listFilesMatchingGlobs,
  globWalkRoot,
} from "./generated-files.js";
export type { ApiDocumentationOptions, ApiDocumentationSurface } from "./api-documentation.js";
export { extractExportedSymbolNames, docsMentionSymbol } from "./api-documentation.js";
export type { EnvConsistencyOptions } from "./env-consistency.js";
export {
  parseDeclaredEnvKeys,
  extractEnvKeysFromSource,
  expandBraceGlob,
} from "./env-consistency.js";
export type { ConfigConsistencyOptions, ConfigConsistencyGroup } from "./config-consistency.js";
export { getJsonPathValue, canonicalizeConfigValue } from "./config-consistency.js";
