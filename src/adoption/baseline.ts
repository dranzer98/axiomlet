import { readFile, writeFile } from "node:fs/promises";
import type { Finding } from "../core/types.js";
import { compareFindings } from "../core/types.js";
import type { FileContentProvider } from "../git/content.js";
import { isInsideRepository, toRepositoryRelativePath } from "../shared/confine-path.js";
import { findingIdentity } from "./identity.js";
import { BASELINE_VERSION, type BaselineDocument, type BaselineFinding } from "./types.js";

export interface BaselineFilterResult {
  active: Finding[];
  baselined: Finding[];
}

/**
 * Convert live findings into a deterministic baseline document.
 */
export function findingsToBaseline(findings: readonly Finding[]): BaselineDocument {
  const sorted = [...findings].sort(compareFindings);
  const entries: BaselineFinding[] = sorted.map((finding) => {
    const entry: BaselineFinding = {
      ruleId: finding.ruleId,
      filePath: finding.filePath,
      message: finding.message,
    };
    if (finding.location !== undefined) {
      const location: BaselineFinding["location"] = {};
      if (finding.location.line !== undefined) {
        location.line = finding.location.line;
      }
      if (finding.location.column !== undefined) {
        location.column = finding.location.column;
      }
      if (finding.location.endLine !== undefined) {
        location.endLine = finding.location.endLine;
      }
      if (finding.location.endColumn !== undefined) {
        location.endColumn = finding.location.endColumn;
      }
      if (
        location.line !== undefined ||
        location.column !== undefined ||
        location.endLine !== undefined ||
        location.endColumn !== undefined
      ) {
        entry.location = location;
      }
    }
    return entry;
  });

  return {
    version: BASELINE_VERSION,
    findings: entries,
  };
}

function baselineEntryToFinding(entry: BaselineFinding): Finding {
  const finding: Finding = {
    ruleId: entry.ruleId,
    severity: "info",
    filePath: entry.filePath,
    message: entry.message,
  };
  if (entry.location !== undefined) {
    finding.location = { ...entry.location };
  }
  return finding;
}

/**
 * Build the set of identity keys from a baseline document.
 */
export function baselineIdentitySet(document: BaselineDocument): Set<string> {
  const ids = new Set<string>();
  for (const entry of document.findings) {
    ids.add(findingIdentity(baselineEntryToFinding(entry)));
  }
  return ids;
}

/**
 * Exclude findings whose identity appears in the baseline.
 */
export function filterBaselineFindings(
  findings: readonly Finding[],
  document: BaselineDocument | undefined,
): BaselineFilterResult {
  if (document === undefined || document.findings.length === 0) {
    return { active: [...findings], baselined: [] };
  }

  const ids = baselineIdentitySet(document);
  const active: Finding[] = [];
  const baselined: Finding[] = [];

  for (const finding of findings) {
    if (ids.has(findingIdentity(finding))) {
      baselined.push(finding);
    } else {
      active.push(finding);
    }
  }

  return { active, baselined };
}

/**
 * Parse and validate a baseline JSON document.
 */
export function parseBaselineDocument(raw: unknown, sourcePath?: string): BaselineDocument {
  const label = sourcePath ?? "baseline";
  if (raw === null || typeof raw !== "object" || Array.isArray(raw)) {
    throw new Error(`${label}: expected a JSON object.`);
  }
  const obj = raw as Record<string, unknown>;
  if (obj["version"] !== BASELINE_VERSION) {
    throw new Error(
      `${label}: unsupported baseline version ${JSON.stringify(obj["version"])}. Expected ${BASELINE_VERSION}.`,
    );
  }
  if (!Array.isArray(obj["findings"])) {
    throw new Error(`${label}: "findings" must be an array.`);
  }

  const findings: BaselineFinding[] = [];
  for (let i = 0; i < obj["findings"].length; i += 1) {
    const item = obj["findings"][i];
    if (item === null || typeof item !== "object" || Array.isArray(item)) {
      throw new Error(`${label}: findings[${i}] must be an object.`);
    }
    const entry = item as Record<string, unknown>;
    if (typeof entry["ruleId"] !== "string" || entry["ruleId"].trim().length === 0) {
      throw new Error(`${label}: findings[${i}].ruleId must be a non-empty string.`);
    }
    if (typeof entry["filePath"] !== "string" || entry["filePath"].trim().length === 0) {
      throw new Error(`${label}: findings[${i}].filePath must be a non-empty string.`);
    }
    if (typeof entry["message"] !== "string") {
      throw new Error(`${label}: findings[${i}].message must be a string.`);
    }

    const baselineFinding: BaselineFinding = {
      ruleId: entry["ruleId"],
      filePath: entry["filePath"],
      message: entry["message"],
    };

    if ("location" in entry && entry["location"] !== undefined) {
      if (
        entry["location"] === null ||
        typeof entry["location"] !== "object" ||
        Array.isArray(entry["location"])
      ) {
        throw new Error(`${label}: findings[${i}].location must be an object when present.`);
      }
      const loc = entry["location"] as Record<string, unknown>;
      const location: NonNullable<BaselineFinding["location"]> = {};
      for (const key of ["line", "column", "endLine", "endColumn"] as const) {
        if (key in loc && loc[key] !== undefined) {
          if (
            typeof loc[key] !== "number" ||
            !Number.isInteger(loc[key]) ||
            (loc[key] as number) < 1
          ) {
            throw new Error(
              `${label}: findings[${i}].location.${key} must be a positive integer when present.`,
            );
          }
          location[key] = loc[key] as number;
        }
      }
      if (Object.keys(location).length > 0) {
        baselineFinding.location = location;
      }
    }

    findings.push(baselineFinding);
  }

  return { version: BASELINE_VERSION, findings };
}

/**
 * Load a baseline file from disk. Missing file returns undefined when `required` is false.
 * When `content` is a non-working-tree snapshot and the path is inside the repository,
 * bytes come from that snapshot instead of the working tree.
 */
export async function loadBaselineFile(
  absolutePath: string,
  options: { required?: boolean; content?: FileContentProvider } = {},
): Promise<BaselineDocument | undefined> {
  const content = options.content;
  if (
    content !== undefined &&
    content.source !== "working-tree" &&
    isInsideRepository(content.repositoryRoot, absolutePath)
  ) {
    const relative = toRepositoryRelativePath(content.repositoryRoot, absolutePath);
    if (relative.length === 0) {
      if (options.required === true) {
        throw new Error(`Baseline path is not a file: ${absolutePath}`);
      }
      return undefined;
    }
    const result = await content.readText(relative);
    if (!result.ok) {
      if (options.required !== true && result.reason === "missing") {
        return undefined;
      }
      throw new Error(result.message);
    }
    return parseBaselineDocument(JSON.parse(result.content) as unknown, absolutePath);
  }

  try {
    const text = await readFile(absolutePath, "utf8");
    return parseBaselineDocument(JSON.parse(text) as unknown, absolutePath);
  } catch (error) {
    if (
      options.required !== true &&
      error !== null &&
      typeof error === "object" &&
      "code" in error &&
      (error as { code?: string }).code === "ENOENT"
    ) {
      return undefined;
    }
    if (error instanceof Error) {
      throw error;
    }
    throw new Error(String(error), { cause: error });
  }
}

/**
 * Write a baseline document with stable JSON formatting.
 */
export async function writeBaselineFile(
  absolutePath: string,
  document: BaselineDocument,
): Promise<void> {
  const normalized = findingsToBaseline(
    document.findings.map((entry) => baselineEntryToFinding(entry)),
  );
  const text = `${JSON.stringify(normalized, null, 2)}\n`;
  await writeFile(absolutePath, text, "utf8");
}

/**
 * Serialize findings directly to a baseline file (sorted, deterministic).
 */
export async function writeFindingsBaseline(
  absolutePath: string,
  findings: readonly Finding[],
): Promise<BaselineDocument> {
  const document = findingsToBaseline(findings);
  await writeBaselineFile(absolutePath, document);
  return document;
}
