import { PYTHON_EXTENSIONS } from "../detect-language.js";
import { createLanguageAnalyzer } from "../shared/create-language-analyzer.js";
import { extractPythonImports } from "./extract.js";

export const pythonAnalyzer = createLanguageAnalyzer({
  id: "python",
  extensions: PYTHON_EXTENSIONS,
  extractImports: extractPythonImports,
});

export class PythonAnalyzer {
  readonly id = pythonAnalyzer.id;
  readonly extensions = pythonAnalyzer.extensions;
  supports = pythonAnalyzer.supports.bind(pythonAnalyzer);
  analyze = pythonAnalyzer.analyze.bind(pythonAnalyzer);
}
