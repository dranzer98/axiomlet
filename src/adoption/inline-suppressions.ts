import type { Finding } from "../core/types.js";
import type { FileContentProvider } from "../git/content.js";
import { createWorkingTreeContentProvider } from "../git/content.js";

/**
 * Inline directive forms (reason after `--` is required):
 *
 *   // axiomlet-disable-next-line <rule> -- <reason>
 *   /* axiomlet-disable-next-line <rule> -- <reason> *\/
 *   # axiomlet-disable-next-line <rule> -- <reason>
 *   // axiomlet-disable-line <rule> -- <reason>
 *
 * Path-only findings (no line) cannot be suppressed inline.
 */

const DIRECTIVE_RE =
  /(?:\/\/|#|\/\*)\s*axiomlet-disable-(next-line|line)\s+(\S+)\s+--\s+(\S.*?)\s*(?:\*\/)?\s*$/;

export interface InlineDirective {
  /** 1-based line of the comment. */
  commentLine: number;
  kind: "next-line" | "line";
  ruleId: string;
  reason: string;
}

export interface InlineSuppressionFilterResult {
  active: Finding[];
  suppressed: Finding[];
}

/**
 * Parse inline suppression directives from a source text.
 */
export function parseInlineDirectives(source: string): InlineDirective[] {
  const lines = source.split(/\r?\n/);
  const directives: InlineDirective[] = [];

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    if (line === undefined) {
      continue;
    }
    const match = DIRECTIVE_RE.exec(line);
    if (match === null) {
      continue;
    }
    const kindRaw = match[1];
    const ruleId = match[2];
    const reasonRaw = match[3];
    if (kindRaw === undefined || ruleId === undefined || reasonRaw === undefined) {
      continue;
    }
    const reason = reasonRaw.trim();
    if (reason.length === 0) {
      continue;
    }
    directives.push({
      commentLine: i + 1,
      kind: kindRaw === "next-line" ? "next-line" : "line",
      ruleId,
      reason,
    });
  }

  return directives;
}

function directiveCoversFinding(directive: InlineDirective, finding: Finding): boolean {
  if (directive.ruleId !== finding.ruleId) {
    return false;
  }
  const line = finding.location?.line;
  if (line === undefined) {
    return false;
  }
  if (directive.kind === "line") {
    return line === directive.commentLine;
  }
  return line === directive.commentLine + 1;
}

export interface InlineSuppressionFilterOptions {
  /** Snapshot-aware reader; defaults to working tree under repositoryRoot. */
  content?: FileContentProvider;
}

/**
 * Filter findings using inline directives found in repository source files.
 * Reads each unique filePath at most once. Missing files are skipped (no match).
 */
export async function filterInlineSuppressions(
  findings: readonly Finding[],
  repositoryRoot: string,
  options?: InlineSuppressionFilterOptions,
): Promise<InlineSuppressionFilterResult> {
  const needsLine = findings.some((finding) => finding.location?.line !== undefined);
  if (!needsLine) {
    return { active: [...findings], suppressed: [] };
  }

  const content = options?.content ?? createWorkingTreeContentProvider(repositoryRoot);

  const pathsNeeded = new Set<string>();
  for (const finding of findings) {
    if (finding.location?.line !== undefined) {
      pathsNeeded.add(finding.filePath);
    }
  }

  const directivesByPath = new Map<string, InlineDirective[]>();
  const sortedPaths = [...pathsNeeded].sort((a, b) => a.localeCompare(b));
  for (const relative of sortedPaths) {
    try {
      const read = await content.readText(relative);
      if (!read.ok) {
        directivesByPath.set(relative, []);
        continue;
      }
      directivesByPath.set(relative, parseInlineDirectives(read.content));
    } catch {
      // Missing or unreadable: treat as no inline directives.
      directivesByPath.set(relative, []);
    }
  }

  const active: Finding[] = [];
  const suppressed: Finding[] = [];

  for (const finding of findings) {
    const directives = directivesByPath.get(finding.filePath) ?? [];
    const matched = directives.some((directive) => directiveCoversFinding(directive, finding));
    if (matched) {
      suppressed.push(finding);
    } else {
      active.push(finding);
    }
  }

  return { active, suppressed };
}
