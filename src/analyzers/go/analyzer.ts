import { GO_EXTENSIONS } from "../detect-language.js";
import { createLanguageAnalyzer } from "../shared/create-language-analyzer.js";
import { extractGoImports } from "./extract.js";

export const goAnalyzer = createLanguageAnalyzer({
  id: "go",
  extensions: GO_EXTENSIONS,
  extractImports: extractGoImports,
});

export class GoAnalyzer {
  readonly id = goAnalyzer.id;
  readonly extensions = goAnalyzer.extensions;
  supports = goAnalyzer.supports.bind(goAnalyzer);
  analyze = goAnalyzer.analyze.bind(goAnalyzer);
}
