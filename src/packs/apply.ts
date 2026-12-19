import { mergeConfigs } from "../config/merge.js";
import type { AxiomletConfig } from "../config/types.js";
import type { FileContentProvider } from "../git/content.js";
import { emptyPackConfig, loadPacks } from "./load.js";
import type { ApplyPacksResult } from "./types.js";

/**
 * Expand `config.packs` into merged config fragments under the repo config.
 * Packs apply left-to-right; repository config overlays and wins conflicts.
 */
export async function applyConfiguredPacks(
  config: AxiomletConfig,
  options: {
    baseDir: string;
    repositoryRoot: string;
    content?: FileContentProvider;
    allowPackageExtensions?: boolean;
  },
): Promise<ApplyPacksResult> {
  if (config.packs.length === 0) {
    return { config, packCount: 0, packs: [] };
  }

  const packs = await loadPacks(config.packs, options);
  let merged = emptyPackConfig();
  for (const pack of packs) {
    merged = mergeConfigs(merged, pack.config);
  }

  const overlay: AxiomletConfig = {
    ...config,
    packs: [],
  };
  const withRepo = mergeConfigs(merged, overlay);
  return {
    config: {
      ...withRepo,
      packs: [...config.packs],
    },
    packCount: packs.length,
    packs,
  };
}
