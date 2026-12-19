export type {
  RuleConfig,
  AxiomletConfig,
  LoadConfigResult,
  ConditionalWhen,
  ConditionalPolicy,
  ProfileDefinition,
} from "./types.js";
export { ConfigError } from "./errors.js";
export { DEFAULT_CONFIG_FILENAME, SUPPORTED_CONFIG_VERSION } from "./defaults.js";
export { validateRawConfig } from "./validate.js";
export { normalizeConfig, normalizeConfigWithDisables } from "./normalize.js";
export type { NormalizedConfigWithDisables } from "./normalize.js";
export { loadConfig, findConfigDirectory, explicitConfigUsesSnapshot } from "./load.js";
export type { LoadConfigOptions } from "./load.js";
export { loadConfigFile, parseConfigFileText } from "./load-file.js";
export type { LoadedConfigFile } from "./load-file.js";
export { mergeConfigs, mergeConfigLayers } from "./merge.js";
export type { ConfigLayer } from "./merge.js";
export {
  loadConfigLayersForDirectory,
  loadConfigLayersForFile,
  nearestConfigKey,
} from "./resolve-layers.js";
export type { RootConfigOverride } from "./resolve-layers.js";
export { partitionChangeSetByConfig } from "./partition.js";
export type { ConfigPartition } from "./partition.js";
export {
  conditionalWhenMatches,
  applySelectedProfiles,
  applyMatchingConditionals,
} from "./conditionals.js";
