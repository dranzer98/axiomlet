import { createHash } from "node:crypto";
import { access, readdir, readFile, stat } from "node:fs/promises";
import path from "node:path";
import type { Finding, Rule, RuleContext } from "../core/types.js";
import { matchAnyGlob } from "../shared/glob.js";
import { assertBoolean, assertPlainObject, assertStringArray, isPlainObject } from "./helpers.js";

export const GENERATED_STAMP_VERSION = 1;
export const GENERATED_STAMP_HEADER = `axiomlet-generated-stamp ${GENERATED_STAMP_VERSION}`;

export interface GeneratedFileGroup {
  /** Glob patterns for generator inputs (schemas, protos, OpenAPI, etc.). */
  inputs: string[];
  /** Glob patterns for generated outputs. */
  outputs: string[];
  /**
   * Optional repository-relative stamp file. When set, the stamp must equal the
   * deterministic hash of all on-disk input and output files matched by this group.
   */
  stamp?: string;
  /**
   * When true (default), an input change requires the stamp (if configured) or at
   * least one matching output path to appear in the same change set.
   */
  requireOutputsInChangeSet: boolean;
}

export interface GeneratedFilesOptions {
  groups: GeneratedFileGroup[];
}

function isActiveChange(kind: string): boolean {
  return kind === "added" || kind === "modified" || kind === "renamed";
}

async function pathExists(absolutePath: string): Promise<boolean> {
  try {
    await access(absolutePath);
    return true;
  } catch {
    return false;
  }
}

/**
 * Directory prefix to start walking before the first glob wildcard.
 */
export function globWalkRoot(pattern: string): string {
  const normalized = pattern.replaceAll("\\", "/");
  const wildcard = normalized.search(/[*?]/);
  if (wildcard < 0) {
    const slash = normalized.lastIndexOf("/");
    return slash >= 0 ? normalized.slice(0, slash) : "";
  }
  const before = normalized.slice(0, wildcard);
  const slash = before.lastIndexOf("/");
  return slash >= 0 ? before.slice(0, slash) : "";
}

async function walkFiles(absoluteDir: string, relativeDir: string): Promise<string[]> {
  let entries: string[];
  try {
    entries = await readdir(absoluteDir);
  } catch {
    return [];
  }

  const files: string[] = [];
  for (const name of entries.sort((a, b) => a.localeCompare(b))) {
    if (name === "node_modules" || name === ".git") {
      continue;
    }
    const childRel = relativeDir.length === 0 ? name : `${relativeDir}/${name}`;
    const childAbs = path.join(absoluteDir, name);
    let info;
    try {
      info = await stat(childAbs);
    } catch {
      continue;
    }
    if (info.isDirectory()) {
      if (name.startsWith(".") && name !== ".") {
        continue;
      }
      files.push(...(await walkFiles(childAbs, childRel.replaceAll("\\", "/"))));
      continue;
    }
    if (info.isFile()) {
      files.push(childRel.replaceAll("\\", "/"));
    }
  }
  return files;
}

/**
 * List repository-relative files that match any of the given globs.
 */
export async function listFilesMatchingGlobs(
  repositoryRoot: string,
  patterns: readonly string[],
): Promise<string[]> {
  const roots = new Set<string>();
  for (const pattern of patterns) {
    roots.add(globWalkRoot(pattern));
  }

  const candidates = new Set<string>();
  for (const root of [...roots].sort((a, b) => a.localeCompare(b))) {
    const absolute = root.length === 0 ? repositoryRoot : path.resolve(repositoryRoot, root);
    const walked = await walkFiles(absolute, root);
    for (const filePath of walked) {
      candidates.add(filePath);
    }
    // Exact file patterns with no wildcards may not appear in a directory walk
    // when the parent is empty; also try direct paths without wildcards.
  }

  for (const pattern of patterns) {
    if (!/[*?]/.test(pattern)) {
      const normalized = pattern.replaceAll("\\", "/");
      if (await pathExists(path.resolve(repositoryRoot, normalized))) {
        candidates.add(normalized);
      }
    }
  }

  return [...candidates]
    .filter((filePath) => matchAnyGlob(patterns, filePath))
    .sort((a, b) => a.localeCompare(b));
}

async function fileSha256(absolutePath: string): Promise<string> {
  const content = await readFile(absolutePath);
  return createHash("sha256").update(content).digest("hex");
}

/**
 * Build the canonical payload hashed into a generated-files stamp.
 * Lines are `path\\tsha256\\n` for every matched input and output file, sorted by path.
 * The stamp path itself is excluded even if it matches an outputs glob.
 */
export async function buildGeneratedStampPayload(
  repositoryRoot: string,
  group: Pick<GeneratedFileGroup, "inputs" | "outputs" | "stamp">,
): Promise<string> {
  const inputFiles = await listFilesMatchingGlobs(repositoryRoot, group.inputs);
  const outputFiles = await listFilesMatchingGlobs(repositoryRoot, group.outputs);
  const stampPath = group.stamp?.replaceAll("\\", "/");
  const all = [...new Set([...inputFiles, ...outputFiles])]
    .filter((filePath) => filePath !== stampPath)
    .sort((a, b) => a.localeCompare(b));

  const lines: string[] = [];
  for (const filePath of all) {
    const digest = await fileSha256(path.resolve(repositoryRoot, filePath));
    lines.push(`${filePath}\t${digest}`);
  }
  return `${lines.join("\n")}${lines.length > 0 ? "\n" : ""}`;
}

/**
 * Compute the full stamp file contents for a group (header + hash line + trailing newline).
 */
export async function computeGeneratedStampContents(
  repositoryRoot: string,
  group: Pick<GeneratedFileGroup, "inputs" | "outputs" | "stamp">,
): Promise<string> {
  const payload = await buildGeneratedStampPayload(repositoryRoot, group);
  const digest = createHash("sha256").update(payload, "utf8").digest("hex");
  return `${GENERATED_STAMP_HEADER}\n${digest}\n`;
}

function parseStampDigest(contents: string): string | undefined {
  const lines = contents.replaceAll("\r\n", "\n").split("\n");
  if (lines[0]?.trim() !== GENERATED_STAMP_HEADER) {
    return undefined;
  }
  const digest = lines[1]?.trim();
  if (digest === undefined || !/^[a-f0-9]{64}$/.test(digest)) {
    return undefined;
  }
  return digest;
}

function parseGroup(
  entry: Record<string, unknown>,
  ruleId: string,
  index: number,
): GeneratedFileGroup {
  for (const key of Object.keys(entry)) {
    if (
      key !== "inputs" &&
      key !== "outputs" &&
      key !== "stamp" &&
      key !== "requireOutputsInChangeSet"
    ) {
      throw new Error(
        `Rule "${ruleId}" options.groups[${index}] has unknown key "${key}". Allowed: inputs, outputs, stamp, requireOutputsInChangeSet.`,
      );
    }
  }
  assertStringArray(entry["inputs"], ruleId, `groups[${index}].inputs`);
  if ((entry["inputs"] as string[]).length === 0) {
    throw new Error(`Rule "${ruleId}" options.groups[${index}].inputs must be a non-empty array.`);
  }
  assertStringArray(entry["outputs"], ruleId, `groups[${index}].outputs`);
  if ((entry["outputs"] as string[]).length === 0) {
    throw new Error(`Rule "${ruleId}" options.groups[${index}].outputs must be a non-empty array.`);
  }

  let stamp: string | undefined;
  if ("stamp" in entry) {
    const value = entry["stamp"];
    if (typeof value !== "string" || value.trim().length === 0) {
      throw new Error(
        `Rule "${ruleId}" options.groups[${index}].stamp must be a non-empty string when set.`,
      );
    }
    stamp = value.replaceAll("\\", "/");
  }

  let requireOutputsInChangeSet = true;
  if ("requireOutputsInChangeSet" in entry) {
    assertBoolean(
      entry["requireOutputsInChangeSet"],
      ruleId,
      `groups[${index}].requireOutputsInChangeSet`,
    );
    requireOutputsInChangeSet = entry["requireOutputsInChangeSet"] as boolean;
  }

  const group: GeneratedFileGroup = {
    inputs: [...(entry["inputs"] as string[])],
    outputs: [...(entry["outputs"] as string[])],
    requireOutputsInChangeSet,
  };
  if (stamp !== undefined) {
    group.stamp = stamp;
  }
  return group;
}

export const generatedFilesRule: Rule = {
  id: "generated-files",
  description:
    "Require generated outputs (and optional stamps) to stay consistent with their generator inputs.",
  defaultSeverity: "error",

  validateOptions(options: unknown): GeneratedFilesOptions {
    const raw = assertPlainObject(options, this.id);
    for (const key of Object.keys(raw)) {
      if (key !== "groups") {
        throw new Error(`Rule "${this.id}" has unknown option "${key}". Allowed options: groups.`);
      }
    }
    if (!("groups" in raw)) {
      throw new Error(`Rule "${this.id}" requires options.groups (array of input/output groups).`);
    }
    const groupsRaw = raw["groups"];
    if (!Array.isArray(groupsRaw) || groupsRaw.length === 0) {
      throw new Error(`Rule "${this.id}" options.groups must be a non-empty array.`);
    }

    const groups: GeneratedFileGroup[] = [];
    for (let i = 0; i < groupsRaw.length; i += 1) {
      const entry = groupsRaw[i];
      if (!isPlainObject(entry)) {
        throw new Error(`Rule "${this.id}" options.groups[${i}] must be a mapping.`);
      }
      groups.push(parseGroup(entry, this.id, i));
    }
    return { groups };
  },

  async evaluate(context: RuleContext): Promise<Finding[]> {
    const options = context.options as GeneratedFilesOptions;
    const findings: Finding[] = [];

    const activePaths = context.changeSet.files
      .filter((file) => isActiveChange(file.kind))
      .map((file) => file.path.replaceAll("\\", "/"))
      .sort((a, b) => a.localeCompare(b));
    const activeSet = new Set(activePaths);

    for (let i = 0; i < options.groups.length; i += 1) {
      const group = options.groups[i]!;
      const changedInputs = activePaths.filter((filePath) => matchAnyGlob(group.inputs, filePath));
      const changedOutputs = activePaths.filter((filePath) =>
        matchAnyGlob(group.outputs, filePath),
      );
      const stampPath = group.stamp;
      const stampChanged = stampPath !== undefined && activeSet.has(stampPath);
      const groupTouched = changedInputs.length > 0 || changedOutputs.length > 0 || stampChanged;

      if (group.requireOutputsInChangeSet && changedInputs.length > 0) {
        if (stampPath !== undefined) {
          if (!activeSet.has(stampPath)) {
            findings.push({
              ruleId: this.id,
              severity: context.severity,
              filePath: changedInputs[0]!,
              message: `Changed generator inputs for groups[${i}] require stamp "${stampPath}" in the same change set.`,
              suggestion: `Regenerate outputs, update ${stampPath}, and include it in the change set.`,
            });
          }
        } else {
          const outputInChangeSet = changedOutputs.length > 0;
          if (!outputInChangeSet) {
            findings.push({
              ruleId: this.id,
              severity: context.severity,
              filePath: changedInputs[0]!,
              message: `Changed generator inputs for groups[${i}] require a matching generated output (${group.outputs.join(", ")}) in the same change set.`,
              suggestion:
                "Regenerate outputs and include them in the change set, or adjust generated-files groups.",
            });
          }
        }
      }

      if (stampPath !== undefined && groupTouched) {
        const absoluteStamp = path.resolve(context.repositoryRoot, stampPath);
        if (!(await pathExists(absoluteStamp))) {
          findings.push({
            ruleId: this.id,
            severity: context.severity,
            filePath: changedInputs[0] ?? changedOutputs[0] ?? stampPath,
            message: `Generated-files groups[${i}] stamp "${stampPath}" is missing.`,
            suggestion: `Create ${stampPath} with axiomlet-generated-stamp contents for the current inputs and outputs.`,
          });
          continue;
        }

        const expected = await computeGeneratedStampContents(context.repositoryRoot, group);
        const expectedDigest = parseStampDigest(expected);
        const actualRaw = await readFile(absoluteStamp, "utf8");
        const actualDigest = parseStampDigest(actualRaw);
        if (actualDigest === undefined) {
          findings.push({
            ruleId: this.id,
            severity: context.severity,
            filePath: stampPath,
            message: `Generated-files groups[${i}] stamp "${stampPath}" has an invalid format.`,
            suggestion: `Rewrite ${stampPath} as "${GENERATED_STAMP_HEADER}" plus a sha256 digest line.`,
          });
          continue;
        }
        if (expectedDigest !== undefined && actualDigest !== expectedDigest) {
          findings.push({
            ruleId: this.id,
            severity: context.severity,
            filePath: stampPath,
            message: `Generated-files groups[${i}] stamp "${stampPath}" does not match current inputs and outputs.`,
            suggestion:
              "Regenerate outputs and refresh the stamp, or restore generated files to match the stamp.",
          });
        }
      }
    }

    return findings;
  },
};
