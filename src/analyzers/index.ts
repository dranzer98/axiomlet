export type {
  ImportReference,
  AnalyzedFile,
  AnalyzerDiagnostic,
  AnalysisResult,
  AnalyzeRequest,
  LanguageAnalyzer,
} from "./types.js";
export {
  AnalyzerRegistry,
  createDefaultAnalyzerRegistry,
  defaultAnalyzerRegistry,
} from "./registry.js";
export { detectLanguage, TYPESCRIPT_EXTENSIONS, JAVASCRIPT_EXTENSIONS } from "./detect-language.js";
export { analyzePaths } from "./analyze-paths.js";
export { TypeScriptAnalyzer, typescriptAnalyzer } from "./typescript/index.js";
export { JavaScriptAnalyzer, javascriptAnalyzer } from "./javascript/index.js";
export {
  PathResolver,
  explicitTsconfigFromLanguages,
} from "./shared/tsconfig-paths.js";
export type { PathMapping, PathResolverOptions } from "./shared/tsconfig-paths.js";
