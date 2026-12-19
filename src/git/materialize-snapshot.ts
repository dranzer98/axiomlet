import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import { rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { listSnapshotFiles, readSnapshotBytes, type FileContentProvider } from "./content.js";

const materializedSnapshotRoots: string[] = [];
let materializedSnapshotCleanupRegistered = false;

function scheduleMaterializedSnapshotCleanup(tempRoot: string): void {
  materializedSnapshotRoots.push(tempRoot);
  if (materializedSnapshotCleanupRegistered) {
    return;
  }
  materializedSnapshotCleanupRegistered = true;
  process.once("exit", () => {
    for (const root of materializedSnapshotRoots) {
      try {
        rmSync(root, { recursive: true, force: true });
      } catch {
        // Best-effort cleanup of materialized snapshot trees.
      }
    }
  });
}

/**
 * Copy every readable snapshot file into a temp directory.
 * Used when an offline tool such as `cargo metadata` must see index/HEAD bytes
 * instead of the working tree.
 */
export async function materializeSnapshotToTemp(content: FileContentProvider): Promise<string> {
  const tempRoot = await mkdtemp(path.join(os.tmpdir(), "axiomlet-snapshot-"));
  try {
    for (const relative of await listSnapshotFiles(content)) {
      const bytes = await readSnapshotBytes(content, relative);
      if (!bytes.ok) {
        continue;
      }
      const destination = path.join(tempRoot, relative);
      await mkdir(path.dirname(destination), { recursive: true });
      await writeFile(destination, bytes.content);
    }
    scheduleMaterializedSnapshotCleanup(tempRoot);
    return tempRoot;
  } catch (error) {
    rmSync(tempRoot, { recursive: true, force: true });
    throw error;
  }
}
