import { access, readFile } from "node:fs/promises";
import path from "node:path";
import { parse as parseYaml } from "yaml";
import type { Finding, Rule, RuleContext } from "../core/types.js";
import { matchAnyGlob } from "../shared/glob.js";
import { listFilesMatchingGlobs } from "../shared/repo-files.js";
import { assertPlainObject, assertStringArray, isPlainObject } from "./helpers.js";

export type ConfigConsistencyGroup =
  | {
      type: "sameValue";
      /** Globs for config files that must share one JSON/YAML value. */
      files: string[];
      /** Dot-separated path into the document (for example `engines.node`). */
      jsonPath: string;
    }
  | {
      type: "companions";
      /** Globs that trigger companion requirements when changed. */
      when: string[];
      /** Repository-relative paths that must join the change set. */
      require: string[];
    };

export interface ConfigConsistencyOptions {
  groups: ConfigConsistencyGroup[];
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
 * Resolve a dotted path such as `engines.node` against a plain object tree.
 */
export function getJsonPathValue(document: unknown, jsonPath: string): unknown {
  const parts = jsonPath.split(".").filter((part) => part.length > 0);
  let current: unknown = document;
  for (const part of parts) {
    if (!isPlainObject(current) || !(part in current)) {
      return undefined;
    }
    current = current[part];
  }
  return current;
}

export function canonicalizeConfigValue(value: unknown): string {
  return JSON.stringify(value) ?? "undefined";
}

async function readConfigDocument(
  repositoryRoot: string,
  filePath: string,
): Promise<{ ok: true; value: unknown } | { ok: false; message: string }> {
  const absolute = path.resolve(repositoryRoot, filePath);
  let raw: string;
  try {
    raw = await readFile(absolute, "utf8");
  } catch {
    return { ok: false, message: `Could not read config file "${filePath}".` };
  }
  const lower = filePath.toLowerCase();
  try {
    if (lower.endsWith(".json") || lower.endsWith(".jsonc")) {
      // Strip simple // and /* */ comments for JSONC-ish configs (tsconfig).
      const withoutComments = raw.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
      return { ok: true, value: JSON.parse(withoutComments) as unknown };
    }
    if (lower.endsWith(".yml") || lower.endsWith(".yaml")) {
      return { ok: true, value: parseYaml(raw) as unknown };
    }
    // Fallback: try JSON then YAML.
    try {
      return { ok: true, value: JSON.parse(raw) as unknown };
    } catch {
      return { ok: true, value: parseYaml(raw) as unknown };
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return { ok: false, message: `Failed to parse "${filePath}": ${message}` };
  }
}

function parseGroup(
  entry: Record<string, unknown>,
  ruleId: string,
  index: number,
): ConfigConsistencyGroup {
  if (!("type" in entry) || typeof entry["type"] !== "string") {
    throw new Error(
      `Rule "${ruleId}" options.groups[${index}].type must be "sameValue" or "companions".`,
    );
  }
  const type = entry["type"];
  if (type === "sameValue") {
    for (const key of Object.keys(entry)) {
      if (key !== "type" && key !== "files" && key !== "jsonPath") {
        throw new Error(
          `Rule "${ruleId}" options.groups[${index}] has unknown key "${key}". Allowed: type, files, jsonPath.`,
        );
      }
    }
    assertStringArray(entry["files"], ruleId, `groups[${index}].files`);
    if ((entry["files"] as string[]).length === 0) {
      throw new Error(`Rule "${ruleId}" options.groups[${index}].files must be a non-empty array.`);
    }
    const jsonPath = entry["jsonPath"];
    if (typeof jsonPath !== "string" || jsonPath.trim().length === 0) {
      throw new Error(
        `Rule "${ruleId}" options.groups[${index}].jsonPath must be a non-empty string.`,
      );
    }
    return {
      type: "sameValue",
      files: [...(entry["files"] as string[])],
      jsonPath: jsonPath.trim(),
    };
  }
  if (type === "companions") {
    for (const key of Object.keys(entry)) {
      if (key !== "type" && key !== "when" && key !== "require") {
        throw new Error(
          `Rule "${ruleId}" options.groups[${index}] has unknown key "${key}". Allowed: type, when, require.`,
        );
      }
    }
    assertStringArray(entry["when"], ruleId, `groups[${index}].when`);
    if ((entry["when"] as string[]).length === 0) {
      throw new Error(`Rule "${ruleId}" options.groups[${index}].when must be a non-empty array.`);
    }
    assertStringArray(entry["require"], ruleId, `groups[${index}].require`);
    if ((entry["require"] as string[]).length === 0) {
      throw new Error(
        `Rule "${ruleId}" options.groups[${index}].require must be a non-empty array.`,
      );
    }
    return {
      type: "companions",
      when: [...(entry["when"] as string[])],
      require: [...(entry["require"] as string[])],
    };
  }
  throw new Error(
    `Rule "${ruleId}" options.groups[${index}].type must be "sameValue" or "companions".`,
  );
}

export const configConsistencyRule: Rule = {
  id: "config-consistency",
  description:
    "Keep related project config files aligned (shared JSON/YAML values and companion change-set paths).",
  defaultSeverity: "error",

  validateOptions(options: unknown): ConfigConsistencyOptions {
    const raw = assertPlainObject(options, this.id);
    for (const key of Object.keys(raw)) {
      if (key !== "groups") {
        throw new Error(`Rule "${this.id}" has unknown option "${key}". Allowed options: groups.`);
      }
    }
    if (!("groups" in raw)) {
      throw new Error(`Rule "${this.id}" requires options.groups (array of consistency groups).`);
    }
    const groupsRaw = raw["groups"];
    if (!Array.isArray(groupsRaw) || groupsRaw.length === 0) {
      throw new Error(`Rule "${this.id}" options.groups must be a non-empty array.`);
    }
    const groups: ConfigConsistencyGroup[] = [];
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
    const options = context.options as ConfigConsistencyOptions;
    const findings: Finding[] = [];

    const activePaths = context.changeSet.files
      .filter((file) => isActiveChange(file.kind))
      .map((file) => file.path.replaceAll("\\", "/"))
      .sort((a, b) => a.localeCompare(b));
    const activeSet = new Set(activePaths);

    for (let i = 0; i < options.groups.length; i += 1) {
      const group = options.groups[i]!;
      if (group.type === "companions") {
        const triggers = activePaths.filter((filePath) => matchAnyGlob(group.when, filePath));
        if (triggers.length === 0) {
          continue;
        }
        for (const required of group.require) {
          const normalized = required.replaceAll("\\", "/");
          if (!activeSet.has(normalized)) {
            findings.push({
              ruleId: this.id,
              severity: context.severity,
              filePath: triggers[0]!,
              message: `Changed paths matching groups[${i}].when require companion "${normalized}" in the same change set.`,
              suggestion: `Include ${normalized} in the change set, or adjust config-consistency companions.`,
            });
          }
        }
        continue;
      }

      // sameValue
      const changedMembers = activePaths.filter((filePath) => matchAnyGlob(group.files, filePath));
      if (changedMembers.length === 0) {
        continue;
      }

      const members = await listFilesMatchingGlobs(context.repositoryRoot, group.files);
      if (members.length === 0) {
        findings.push({
          ruleId: this.id,
          severity: context.severity,
          filePath: changedMembers[0]!,
          message: `config-consistency groups[${i}] has no on-disk files matching ${group.files.join(", ")}.`,
          suggestion: "Add the config files or adjust the files globs.",
        });
        continue;
      }

      const values = new Map<string, string>();
      for (const member of members) {
        if (!(await pathExists(path.resolve(context.repositoryRoot, member)))) {
          continue;
        }
        const parsed = await readConfigDocument(context.repositoryRoot, member);
        if (!parsed.ok) {
          findings.push({
            ruleId: this.id,
            severity: context.severity,
            filePath: member,
            message: parsed.message,
            suggestion: "Fix the config file syntax or path.",
          });
          continue;
        }
        const value = getJsonPathValue(parsed.value, group.jsonPath);
        values.set(member, canonicalizeConfigValue(value));
      }

      const distinct = [...new Set(values.values())];
      if (distinct.length > 1) {
        const summary = [...values.entries()]
          .map(([filePath, value]) => `${filePath}=${value}`)
          .join("; ");
        findings.push({
          ruleId: this.id,
          severity: context.severity,
          filePath: changedMembers[0]!,
          message: `config-consistency groups[${i}] jsonPath "${group.jsonPath}" differs across files: ${summary}.`,
          suggestion: `Align ${group.jsonPath} across ${group.files.join(", ")}, or split the group.`,
        });
      }
    }

    return findings;
  },
};
