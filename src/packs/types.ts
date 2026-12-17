import type { AxiomletConfig } from "../config/types.js";

/** Loaded policy pack after validation and normalization. */
export interface LoadedPack {
  /** Pack id from the pack manifest. */
  id: string;
  /** Optional human description. */
  description?: string;
  /** Absolute path to the pack YAML file. */
  packPath: string;
  /** Config fragment contributed by the pack (`packs` always empty). */
  config: AxiomletConfig;
}

export interface ApplyPacksResult {
  config: AxiomletConfig;
  /** Number of pack files successfully loaded for this config. */
  packCount: number;
  /** Loaded packs in application order. */
  packs: LoadedPack[];
}
