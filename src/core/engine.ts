import type {
  EngineResult,
  Finding,
  PolicyEngine,
  PolicyEngineCheckInput,
  RuleContext,
} from "./types.js";
import { compareFindings } from "./types.js";

function createEngine(): PolicyEngine {
  return {
    async check(input: PolicyEngineCheckInput): Promise<EngineResult> {
      const findings: Finding[] = [];
      // Evaluate in stable rule-id order for determinism.
      const enabled = [...input.rules].sort((a, b) => a.rule.id.localeCompare(b.rule.id));

      for (const entry of enabled) {
        const context: RuleContext = {
          repositoryRoot: input.repositoryRoot,
          changeSet: input.changeSet,
          options: entry.options,
          severity: entry.severity,
          analysis: input.analysis,
          ...(input.commitSubjects !== undefined ? { commitSubjects: input.commitSubjects } : {}),
          ...(input.content !== undefined ? { content: input.content } : {}),
        };
        const ruleFindings = await entry.rule.evaluate(context);
        findings.push(...ruleFindings);
      }

      findings.sort(compareFindings);
      return { findings };
    },
  };
}

export function createPolicyEngine(): PolicyEngine {
  return createEngine();
}

export const defaultPolicyEngine: PolicyEngine = createPolicyEngine();

/**
 * Count findings by severity (stable keys).
 */
export function summarizeFindings(findings: readonly Finding[]): {
  error: number;
  warning: number;
  info: number;
} {
  const summary = { error: 0, warning: 0, info: 0 };
  for (const finding of findings) {
    summary[finding.severity] += 1;
  }
  return summary;
}

export function hasErrorFindings(findings: readonly Finding[]): boolean {
  return findings.some((finding) => finding.severity === "error");
}
