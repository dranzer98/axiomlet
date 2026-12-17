import { JAVA_EXTENSIONS } from "../detect-language.js";
import { createLanguageAnalyzer } from "../shared/create-language-analyzer.js";
import { extractJavaImports } from "./extract.js";

export const javaAnalyzer = createLanguageAnalyzer({
  id: "java",
  extensions: JAVA_EXTENSIONS,
  extractImports: extractJavaImports,
});

export class JavaAnalyzer {
  readonly id = javaAnalyzer.id;
  readonly extensions = javaAnalyzer.extensions;
  supports = javaAnalyzer.supports.bind(javaAnalyzer);
  analyze = javaAnalyzer.analyze.bind(javaAnalyzer);
}
