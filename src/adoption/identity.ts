import type { Finding } from "../core/types.js";

/**
 * Stable finding identity for suppressions and baselines.
 *
 * Components (in order): ruleId, filePath, line (0 if unknown), column (0 if unknown),
 * message. The message is included so distinct violations of the same rule on the same
 * location stay distinct. Separators are ASCII unit separators so path/message text
 * cannot collide with the encoding.
 */
export function findingIdentity(finding: Finding): string {
  const line = finding.location?.line ?? 0;
  const column = finding.location?.column ?? 0;
  return [finding.ruleId, finding.filePath, String(line), String(column), finding.message].join(
    "\u001f",
  );
}

/**
 * Compare two identity strings using ordinary string order (deterministic).
 */
export function compareIdentities(a: string, b: string): number {
  return a.localeCompare(b);
}
