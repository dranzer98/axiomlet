import { CSHARP_EXTENSIONS } from "../detect-language.js";
import { createLanguageAnalyzer } from "../shared/create-language-analyzer.js";
import { extractCsharpImports } from "./extract.js";

export const csharpAnalyzer = createLanguageAnalyzer({
  id: "csharp",
  extensions: CSHARP_EXTENSIONS,
  extractImports: extractCsharpImports,
});

export class CsharpAnalyzer {
  readonly id = csharpAnalyzer.id;
  readonly extensions = csharpAnalyzer.extensions;
  supports = csharpAnalyzer.supports.bind(csharpAnalyzer);
  analyze = csharpAnalyzer.analyze.bind(csharpAnalyzer);
}
