/**
 * Example Axiomlet plugin: custom rule that flags TODO comments in changed files.
 *
 * Reads file text from `context.content` when the CLI supplies a snapshot
 * provider (`--staged`, `--base`, or a working-tree check). It does not read
 * candidate working-tree files when a snapshot is selected.
 *
 * Enable in `.axiomlet.yml`:
 *
 * ```yaml
 * version: 1
 * plugins:
 *   - ./examples/plugins/no-todo-comments.mjs
 * rules:
 *   example/no-todo-comments:
 *     severity: warning
 * ```
 */

/**
 * @param {{ content?: { readText: (path: string) => Promise<{ ok: true, content: string } | { ok: false }> }, changeSet: { staged?: boolean, baseRef?: string }, repositoryRoot: string }} context
 * @param {string} filePath
 * @returns {Promise<string | undefined>}
 */
async function readChangedText(context, filePath) {
  if (context.content !== undefined) {
    const result = await context.content.readText(filePath);
    return result.ok ? result.content : undefined;
  }
  if (context.changeSet.staged === true || context.changeSet.baseRef !== undefined) {
    return undefined;
  }
  const { readFile } = await import("node:fs/promises");
  const path = await import("node:path");
  try {
    return await readFile(path.join(context.repositoryRoot, filePath), "utf8");
  } catch {
    return undefined;
  }
}

/** @type {import('../../dist/index.js').Rule} */
const noTodoCommentsRule = {
  id: "example/no-todo-comments",
  description: "Flag TODO comments in changed source files (example plugin).",
  defaultSeverity: "warning",

  validateOptions(options) {
    if (options === undefined || options === null) {
      return {};
    }
    if (typeof options !== "object" || Array.isArray(options)) {
      throw new Error('Rule "example/no-todo-comments" options must be an object.');
    }
    const raw = /** @type {Record<string, unknown>} */ (options);
    for (const key of Object.keys(raw)) {
      throw new Error(
        `Rule "example/no-todo-comments" has unknown option "${key}". This rule takes no options.`,
      );
    }
    return {};
  },

  async evaluate(context) {
    const findings = [];
    const files = [...context.changeSet.files]
      .filter((file) => file.kind !== "deleted")
      .sort((a, b) => a.path.localeCompare(b.path));

    for (const file of files) {
      const content = await readChangedText(context, file.path);
      if (content === undefined) {
        continue;
      }
      const lines = content.split(/\r?\n/);
      for (let i = 0; i < lines.length; i += 1) {
        const line = lines[i] ?? "";
        const match = /\bTODO\b/.exec(line);
        if (match === null) {
          continue;
        }
        findings.push({
          ruleId: this.id,
          severity: context.severity,
          filePath: file.path,
          message: `TODO comment found: ${line.trim()}`,
          location: { line: i + 1, column: (match.index ?? 0) + 1 },
          suggestion: "Resolve or remove the TODO before merging.",
        });
      }
    }
    return findings;
  },
};

export const axiomletPlugin = {
  pluginApiVersion: 1,
  rules: [noTodoCommentsRule],
};
