import type { Finding } from "../core/types.js";
import { matchAnyGlob } from "../shared/glob.js";
import type { SuppressionConfig } from "./types.js";

export interface SuppressionFilterResult {
  active: Finding[];
  suppressed: Finding[];
}

export interface SuppressionFilterOptions {
  /**
   * UTC calendar day (`YYYY-MM-DD`) used to evaluate `expires`.
   * Defaults to the current UTC date.
   */
  asOfDate?: string;
}

const EXPIRES_DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

/**
 * Return today's UTC calendar date as `YYYY-MM-DD`.
 */
export function utcCalendarDate(date: Date = new Date()): string {
  const year = date.getUTCFullYear();
  const month = String(date.getUTCMonth() + 1).padStart(2, "0");
  const day = String(date.getUTCDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

/**
 * True when `value` is a valid calendar `YYYY-MM-DD` (including month/day bounds).
 */
export function isValidExpiresDate(value: string): boolean {
  const match = EXPIRES_DATE_PATTERN.exec(value);
  if (match === null) {
    return false;
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) {
    return false;
  }
  const probe = new Date(Date.UTC(year, month - 1, day));
  return (
    probe.getUTCFullYear() === year &&
    probe.getUTCMonth() === month - 1 &&
    probe.getUTCDate() === day
  );
}

/**
 * Drop findings that match a config suppression (rule + optional path globs).
 * Does not validate reasons (validation happens at config load).
 * Entries with `expires` before `asOfDate` do not suppress.
 */
export function filterConfigSuppressions(
  findings: readonly Finding[],
  suppressions: readonly SuppressionConfig[],
  options: SuppressionFilterOptions = {},
): SuppressionFilterResult {
  if (suppressions.length === 0) {
    return { active: [...findings], suppressed: [] };
  }

  const asOfDate = options.asOfDate ?? utcCalendarDate();
  const active: Finding[] = [];
  const suppressed: Finding[] = [];

  for (const finding of findings) {
    if (isConfigSuppressed(finding, suppressions, asOfDate)) {
      suppressed.push(finding);
    } else {
      active.push(finding);
    }
  }

  return { active, suppressed };
}

function isSuppressionUnexpired(entry: SuppressionConfig, asOfDate: string): boolean {
  if (entry.expires === undefined) {
    return true;
  }
  // Inclusive end date: still active on the expires day.
  return asOfDate <= entry.expires;
}

function isConfigSuppressed(
  finding: Finding,
  suppressions: readonly SuppressionConfig[],
  asOfDate: string,
): boolean {
  for (const entry of suppressions) {
    if (entry.rule !== finding.ruleId) {
      continue;
    }
    if (!isSuppressionUnexpired(entry, asOfDate)) {
      continue;
    }
    if (entry.paths.length === 0) {
      return true;
    }
    if (matchAnyGlob(entry.paths, finding.filePath)) {
      return true;
    }
  }
  return false;
}
