/**
 * Example Axiomlet plugin: custom rule that flags TODO comments in changed files.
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
    const { readFile } = await import("node:fs/promises");
    const path = await import("node:path");
    const findings = [];
    const files = [...context.changeSet.files]
      .filter((file) => file.kind !== "deleted")
      .sort((a, b) => a.path.localeCompare(b.path));

    for (const file of files) {
      const absolute = path.join(context.repositoryRoot, file.path);
      let content;
      try {
        content = await readFile(absolute, "utf8");
      } catch {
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
