/**
 * Map file extensions to language ids.
 * Language detection is routing only; policy evaluation must not depend on this.
 */

const EXTENSION_TO_LANGUAGE: Readonly<Record<string, string>> = {
  ".ts": "typescript",
  ".tsx": "typescript",
  ".js": "javascript",
  ".jsx": "javascript",
  ".py": "python",
  ".go": "go",
  ".java": "java",
  ".cs": "csharp",
  ".rs": "rust",
  ".c": "cpp",
  ".cc": "cpp",
  ".cpp": "cpp",
  ".cxx": "cpp",
  ".h": "cpp",
  ".hh": "cpp",
  ".hpp": "cpp",
  ".hxx": "cpp",
};

/**
 * Return the language id for a path, or undefined when unsupported.
 */
export function detectLanguage(filePath: string): string | undefined {
  const base = filePath.replaceAll("\\", "/");
  const slash = base.lastIndexOf("/");
  const name = slash >= 0 ? base.slice(slash + 1) : base;
  const dot = name.lastIndexOf(".");
  if (dot <= 0) {
    return undefined;
  }
  const ext = name.slice(dot).toLowerCase();
  return EXTENSION_TO_LANGUAGE[ext];
}

/** Extensions covered by the TypeScript analyzer. */
export const TYPESCRIPT_EXTENSIONS = [".ts", ".tsx"] as const;

/** Extensions covered by the JavaScript analyzer. */
export const JAVASCRIPT_EXTENSIONS = [".js", ".jsx"] as const;

/** Extensions covered by the Python analyzer. */
export const PYTHON_EXTENSIONS = [".py"] as const;

/** Extensions covered by the Go analyzer. */
export const GO_EXTENSIONS = [".go"] as const;

/** Extensions covered by the Java analyzer. */
export const JAVA_EXTENSIONS = [".java"] as const;

/** Extensions covered by the C# analyzer. */
export const CSHARP_EXTENSIONS = [".cs"] as const;

/** Extensions covered by the Rust analyzer. */
export const RUST_EXTENSIONS = [".rs"] as const;

/** Extensions covered by the C/C++ analyzer. */
export const CPP_EXTENSIONS = [".c", ".cc", ".cpp", ".cxx", ".h", ".hh", ".hpp", ".hxx"] as const;
