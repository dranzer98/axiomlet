/**
 * Example Axiomlet plugin: language analyzer for `.txt` files.
 *
 * Registers a trivial analyzer so import-closure analysis can include plain text
 * when a custom rule needs it. Does not extract imports.
 *
 * Reads file text from `request.content` when the CLI supplies a snapshot
 * provider. It does not read candidate working-tree files when that provider
 * is present.
 *
 * Enable in `.axiomlet.yml`:
 *
 * ```yaml
 * version: 1
 * plugins:
 *   - ./examples/plugins/plaintext-analyzer.mjs
 * ```
 */

/**
 * @param {{ content?: { readText: (path: string) => Promise<{ ok: boolean }> }, repositoryRoot: string }} request
 * @param {string} filePath
 * @returns {Promise<boolean>}
 */
async function canReadText(request, filePath) {
  if (request.content !== undefined) {
    const result = await request.content.readText(filePath);
    return result.ok;
  }
  const { readFile } = await import("node:fs/promises");
  const path = await import("node:path");
  try {
    await readFile(path.join(request.repositoryRoot, filePath), "utf8");
    return true;
  } catch {
    return false;
  }
}

/** @type {import('../../dist/index.js').LanguageAnalyzer} */
const plaintextAnalyzer = {
  id: "example-plaintext",
  extensions: [".txt"],

  supports(filePath) {
    return filePath.toLowerCase().replaceAll("\\", "/").endsWith(".txt");
  },

  async analyze(request) {
    const files = [];
    for (const filePath of [...request.filePaths].sort((a, b) => a.localeCompare(b))) {
      if (!this.supports(filePath)) {
        continue;
      }
      const readable = await canReadText(request, filePath);
      if (!readable) {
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
