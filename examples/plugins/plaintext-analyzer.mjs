/**
 * Example Axiomlet plugin: language analyzer for `.txt` files.
 *
 * Registers a trivial analyzer so import-closure analysis can include plain text
 * when a custom rule needs it. Does not extract imports.
 *
 * Enable in `.axiomlet.yml`:
 *
 * ```yaml
 * version: 1
 * plugins:
 *   - ./examples/plugins/plaintext-analyzer.mjs
 * ```
 */

/** @type {import('../../dist/index.js').LanguageAnalyzer} */
const plaintextAnalyzer = {
  id: "example-plaintext",
  extensions: [".txt"],

  supports(filePath) {
    return filePath.toLowerCase().replaceAll("\\", "/").endsWith(".txt");
  },

  async analyze(request) {
    const { readFile } = await import("node:fs/promises");
    const path = await import("node:path");
    const files = [];
    for (const filePath of [...request.filePaths].sort((a, b) => a.localeCompare(b))) {
      if (!this.supports(filePath)) {
        continue;
      }
      const absolute = path.join(request.repositoryRoot, filePath);
      try {
        await readFile(absolute, "utf8");
      } catch {
        files.push({
          filePath,
          languageId: this.id,
          imports: [],
          diagnostics: [
            {
              message: `Unable to read ${filePath}`,
              severity: "error",
            },
          ],
        });
        continue;
      }
      files.push({
        filePath,
        languageId: this.id,
        imports: [],
      });
    }
    return { files };
  },
};

export const axiomletPlugin = {
  pluginApiVersion: 1,
  analyzers: [plaintextAnalyzer],
};
