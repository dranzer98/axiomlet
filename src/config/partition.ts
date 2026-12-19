import type { ChangeSet, ChangedFile } from "../core/types.js";
import type { FileContentProvider } from "../git/content.js";
import type { ConfigLayer } from "./merge.js";
import { mergeConfigLayers } from "./merge.js";
import type { AxiomletConfig } from "./types.js";
import {
  loadConfigLayersForFile,
  nearestConfigKey,
  type RootConfigOverride,
} from "./resolve-layers.js";

export interface ConfigPartition {
  /** Repository-relative directory of the nearest config ("" = root). */
  key: string;
  layers: ConfigLayer[];
  effective: AxiomletConfig;
  /** Absolute directory of the nearest config file. */
  nearestDirectory: string;
  changeSet: ChangeSet;
}

/**
 * Partition a change set by nearest nested `.axiomlet.yml`, merging root→package.
 * Files with no config layers (should not happen when root exists) are skipped.
 * When `content` is set, nested configs are loaded from the selected snapshot.
 */
export async function partitionChangeSetByConfig(
  repositoryRoot: string,
  changeSet: ChangeSet,
  filename?: string,
  content?: FileContentProvider,
  rootOverride?: RootConfigOverride,
): Promise<ConfigPartition[]> {
  const groups = new Map<
    string,
    {
      layers: ConfigLayer[];
      files: ChangedFile[];
    }
  >();

  const sortedFiles = [...changeSet.files].sort((a, b) => a.path.localeCompare(b.path));
  for (const file of sortedFiles) {
    const layers = await loadConfigLayersForFile(
      repositoryRoot,
      file.path,
      filename,
      content,
      rootOverride,
    );
    if (layers.length === 0) {
      continue;
    }
    const key = nearestConfigKey(layers);
    const existing = groups.get(key);
    if (existing !== undefined) {
      existing.files.push(file);
    } else {
      groups.set(key, { layers, files: [file] });
    }
  }

  const keys = [...groups.keys()].sort((a, b) => a.localeCompare(b));
  const partitions: ConfigPartition[] = [];
  for (const key of keys) {
    const group = groups.get(key)!;
    const effective = mergeConfigLayers(group.layers);
    const nearest = group.layers[group.layers.length - 1]!;
    partitions.push({
      key,
      layers: group.layers,
      effective,
      nearestDirectory: nearest.directory,
      changeSet: {
        files: group.files,
        ...(changeSet.baseRef !== undefined ? { baseRef: changeSet.baseRef } : {}),
        ...(changeSet.staged !== undefined ? { staged: changeSet.staged } : {}),
      },
    });
  }
  return partitions;
}
