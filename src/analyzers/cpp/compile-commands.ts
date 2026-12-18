import path from "node:path";
import type { FileContentProvider } from "../../git/content.js";
import type { AnalyzerDiagnostic } from "../types.js";

/** Default repo-relative compile database filename when present. */
export const DEFAULT_COMPILE_COMMANDS_PATH = "compile_commands.json";

/**
 * Read optional `languages.cpp.compileCommands` from normalized Axiomlet config.
 */
export function explicitCompileCommandsFromLanguages(
  languages: Record<string, unknown> | undefined,
): string | undefined {
  if (languages === undefined) {
    return undefined;
  }
  const cpp = languages["cpp"];
  if (typeof cpp !== "object" || cpp === null || Array.isArray(cpp)) {
    return undefined;
  }
  const compileCommands = (cpp as Record<string, unknown>)["compileCommands"];
  if (typeof compileCommands !== "string" || compileCommands.trim().length === 0) {
    return undefined;
  }
  return compileCommands.trim().replaceAll("\\", "/");
}

/**
 * Read optional `languages.cpp.includePaths` from normalized Axiomlet config.
 */
export function includePathsFromLanguages(
  languages: Record<string, unknown> | undefined,
): string[] | undefined {
  if (languages === undefined) {
    return undefined;
  }
  const cpp = languages["cpp"];
  if (typeof cpp !== "object" || cpp === null || Array.isArray(cpp)) {
    return undefined;
  }
  const raw = (cpp as Record<string, unknown>)["includePaths"];
  if (!Array.isArray(raw)) {
    return undefined;
  }
  return raw.filter((entry): entry is string => typeof entry === "string");
}

export interface ResolvedCompileCommands {
  path?: string;
  /** True when the path came from `languages.cpp.compileCommands`. */
  explicit: boolean;
  diagnostics: AnalyzerDiagnostic[];
}

/**
 * Resolve which compile_commands.json to use: explicit config, else repo-root default when present.
 */
export async function resolveCompileCommandsPath(options: {
  explicitPath?: string;
  content: FileContentProvider;
}): Promise<ResolvedCompileCommands> {
  if (options.explicitPath !== undefined) {
    try {
      if (await options.content.exists(options.explicitPath)) {
        return { path: options.explicitPath, explicit: true, diagnostics: [] };
      }
    } catch {
      // fall through to missing diagnostic
    }
    return {
      explicit: true,
      diagnostics: [
        {
          message: `Configured languages.cpp.compileCommands not found: ${options.explicitPath}`,
          severity: "warning",
        },
      ],
    };
  }

  try {
    if (await options.content.exists(DEFAULT_COMPILE_COMMANDS_PATH)) {
      return {
        path: DEFAULT_COMPILE_COMMANDS_PATH,
        explicit: false,
        diagnostics: [],
      };
    }
  } catch {
    // ignore; treat as absent
  }
  return { explicit: false, diagnostics: [] };
}

/**
 * Extract `-I` / `-isystem` / `-iquote` directory arguments from a compile command string.
 */
export function includeDirsFromCompileCommand(command: string): string[] {
  const dirs: string[] = [];
  const tokens = tokenizeCommand(command);
  for (let i = 0; i < tokens.length; i += 1) {
    const token = tokens[i] ?? "";
    if (token === "-I" || token === "-isystem" || token === "-iquote" || token === "-idirafter") {
      const next = tokens[i + 1];
      if (next !== undefined && next.length > 0) {
        dirs.push(next);
        i += 1;
      }
      continue;
    }
    for (const prefix of ["-isystem", "-iquote", "-idirafter", "-I"] as const) {
      if (token.startsWith(prefix) && token.length > prefix.length) {
        dirs.push(token.slice(prefix.length));
        break;
      }
    }
  }
  return dirs;
}

function tokenizeCommand(command: string): string[] {
  const tokens: string[] = [];
  let current = "";
  let quote: '"' | "'" | null = null;
  for (let i = 0; i < command.length; i += 1) {
    const ch = command[i] ?? "";
    if (quote !== null) {
      if (ch === quote) {
        quote = null;
      } else {
        current += ch;
      }
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      continue;
    }
    if (/\s/.test(ch)) {
      if (current.length > 0) {
        tokens.push(current);
        current = "";
      }
      continue;
    }
    current += ch;
  }
  if (current.length > 0) {
    tokens.push(current);
  }
  return tokens;
}

function toRepoRelative(
  repositoryRoot: string,
  directory: string,
  includeDir: string,
): string | undefined {
  const root = path.resolve(repositoryRoot);
  const baseDir = path.isAbsolute(directory)
    ? path.resolve(directory)
    : path.resolve(root, directory.length > 0 ? directory : ".");
  const absolute = path.isAbsolute(includeDir)
    ? path.resolve(includeDir)
    : path.resolve(baseDir, includeDir);
  const relative = path.relative(root, absolute);
  if (relative.startsWith("..") || path.isAbsolute(relative)) {
    return undefined;
  }
  return relative.split(path.sep).join("/");
}

interface CompileCommandEntry {
  directory?: string;
  command?: string;
  arguments?: string[];
  file?: string;
}

export interface IncludePathsFromCompileCommandsResult {
  includePaths: string[];
  diagnostics: AnalyzerDiagnostic[];
}

/**
 * Load include directories for a source file from `compile_commands.json` when present.
 * Offline only: reads the snapshot file; never invokes a compiler.
 */
export async function includePathsFromCompileCommands(
  repositoryRoot: string,
  filePath: string,
  compileCommandsPath: string,
  content: FileContentProvider,
): Promise<IncludePathsFromCompileCommandsResult> {
  const read = await content.readText(compileCommandsPath);
  if (!read.ok) {
    return {
      includePaths: [],
      diagnostics: [
        {
          message: `Failed to read compile_commands.json (${compileCommandsPath}): ${read.message}`,
          severity: "warning",
        },
      ],
    };
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(read.content) as unknown;
  } catch {
    return {
      includePaths: [],
      diagnostics: [
        {
          message: `Invalid compile_commands.json (${compileCommandsPath}): JSON parse failed`,
          severity: "warning",
        },
      ],
    };
  }
  if (!Array.isArray(parsed)) {
    return {
      includePaths: [],
      diagnostics: [
        {
          message: `Invalid compile_commands.json (${compileCommandsPath}): expected a JSON array`,
          severity: "warning",
        },
      ],
    };
  }

  const normalizedFile = filePath.replaceAll("\\", "/");
  const baseName = path.posix.basename(normalizedFile);
  let matched: CompileCommandEntry | undefined;
  for (const entry of parsed) {
    if (typeof entry !== "object" || entry === null || Array.isArray(entry)) {
      continue;
    }
    const record = entry as CompileCommandEntry;
    const file = typeof record.file === "string" ? record.file.replaceAll("\\", "/") : "";
    if (file.length === 0) {
      continue;
    }
    if (
      file === normalizedFile ||
      file.endsWith(`/${normalizedFile}`) ||
      path.posix.basename(file) === baseName
    ) {
      matched = record;
      if (file === normalizedFile || file.endsWith(`/${normalizedFile}`)) {
        break;
      }
    }
  }
  if (matched === undefined) {
    return { includePaths: [], diagnostics: [] };
  }

  const directory =
    typeof matched.directory === "string" && matched.directory.length > 0
      ? matched.directory
      : repositoryRoot;
  let command = "";
  if (typeof matched.command === "string") {
    command = matched.command;
  } else if (Array.isArray(matched.arguments)) {
    command = matched.arguments.filter((arg) => typeof arg === "string").join(" ");
  }
  const dirs = includeDirsFromCompileCommand(command);
  const relativeDirs: string[] = [];
  for (const dir of dirs) {
    const relative = toRepoRelative(repositoryRoot, directory, dir);
    if (relative !== undefined) {
      relativeDirs.push(relative);
    }
  }
  return { includePaths: [...new Set(relativeDirs)], diagnostics: [] };
}
