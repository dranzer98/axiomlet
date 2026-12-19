import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import path from "node:path";
import ts from "typescript";
import {
  listSnapshotFiles,
  normalizeRepositoryRelativePath,
  type FileContentProvider,
} from "../../git/content.js";

export interface PathMapping {
  /** Absolute path to the tsconfig/jsconfig that owns these mappings. */
  configPath: string;
  /** Absolute directory used as baseUrl (tsconfig dir when baseUrl omitted). */
  baseUrl: string;
  /** Exact specifier → substitution targets (absolute-path templates). */
  exact: Map<string, string[]>;
  /** Pattern mappings with a single `*` wildcard. */
  patterns: Array<{
    prefix: string;
    suffix: string;
    targets: string[];
  }>;
}

export interface PathResolverOptions {
  repositoryRoot: string;
  /**
   * Optional repo-relative path to a tsconfig/jsconfig from
   * `languages.typescript.tsconfig`. When set, used for every file.
   */
  explicitTsconfig?: string;
  /**
   * Snapshot content for `--staged` / `--base` analysis. When omitted, or when
   * the provider reads the working tree, path maps use TypeScript filesystem APIs.
   */
  content?: FileContentProvider;
}

interface SnapshotTsconfigStore {
  /** Repo-relative posix path → UTF-8 text. */
  readonly files: ReadonlyMap<string, string>;
}

/**
 * Resolve path aliases from TypeScript/JavaScript config `compilerOptions.paths`.
 * Caches per config file. Never executes repository source.
 */
export class PathResolver {
  private readonly repositoryRoot: string;
  private readonly explicitTsconfig: string | undefined;
  private snapshot: SnapshotTsconfigStore | undefined;
  private readonly mappingByConfig = new Map<string, PathMapping | null>();
  private readonly configForDir = new Map<string, string | null>();

  constructor(options: PathResolverOptions) {
    this.repositoryRoot = path.resolve(options.repositoryRoot);
    this.explicitTsconfig =
      options.explicitTsconfig !== undefined && options.explicitTsconfig.trim().length > 0
        ? options.explicitTsconfig.replaceAll("\\", "/")
        : undefined;
    this.snapshot = undefined;
  }

  /**
   * Build a resolver for the selected analysis snapshot.
   * Working-tree checks keep TypeScript filesystem discovery. Index and HEAD
   * checks preload tsconfig/jsconfig bytes from `content` and never call `ts.sys`.
   */
  static async create(options: PathResolverOptions): Promise<PathResolver> {
    const content = options.content;
    if (content === undefined || content.source === "working-tree") {
      return new PathResolver(options);
    }
    const snapshot = await loadSnapshotTsconfigs(content, options.explicitTsconfig);
    return PathResolver.fromSnapshot(options, snapshot);
  }

  private static fromSnapshot(
    options: PathResolverOptions,
    snapshot: SnapshotTsconfigStore,
  ): PathResolver {
    const resolver = new PathResolver(options);
    resolver.snapshot = snapshot;
    return resolver;
  }

  /**
   * Map a non-relative import specifier to a repository-relative path candidate
   * (no extension probing). Returns undefined when no path mapping matches.
   */
  resolveAlias(filePath: string, specifier: string): string | undefined {
    if (specifier.startsWith("./") || specifier.startsWith("../")) {
      return undefined;
    }
    if (specifier.startsWith("node:") || specifier.startsWith("data:")) {
      return undefined;
    }

    const mapping = this.mappingForFile(filePath);
    if (mapping === null) {
      return undefined;
    }

    const exactTargets = mapping.exact.get(specifier);
    if (exactTargets !== undefined && exactTargets.length > 0) {
      return toRepoRelative(this.repositoryRoot, exactTargets[0]!);
    }

    let best:
      | {
          prefixLength: number;
          target: string;
        }
      | undefined;
    for (const pattern of mapping.patterns) {
      if (!specifier.startsWith(pattern.prefix) || !specifier.endsWith(pattern.suffix)) {
        continue;
      }
      const star = specifier.slice(pattern.prefix.length, specifier.length - pattern.suffix.length);
      // Patterns require the `*` to match something unless prefix+suffix cover all.
      if (
        pattern.prefix.length + pattern.suffix.length > 0 &&
        star.length === 0 &&
        pattern.prefix + pattern.suffix !== specifier
      ) {
        // empty star is allowed (TypeScript permits `@app/` → `src/`)
      }
      const prefixLength = pattern.prefix.length + pattern.suffix.length;
      if (best !== undefined && prefixLength < best.prefixLength) {
        continue;
      }
      const rawTarget = pattern.targets[0];
      if (rawTarget === undefined) {
        continue;
      }
      const substituted = rawTarget.replace(/\*/g, star);
      best = { prefixLength, target: substituted };
    }

    if (best === undefined) {
      return undefined;
    }
    return toRepoRelative(this.repositoryRoot, best.target);
  }

  private mappingForFile(filePath: string): PathMapping | null {
    if (this.explicitTsconfig !== undefined) {
      return this.loadMapping(path.resolve(this.repositoryRoot, this.explicitTsconfig));
    }

    const absoluteFile = path.resolve(this.repositoryRoot, filePath);
    let dir = path.dirname(absoluteFile);
    const root = this.repositoryRoot;

    while (true) {
      const normalizedDir = dir.replaceAll("\\", "/");
      const cached = this.configForDir.get(normalizedDir);
      if (cached !== undefined) {
        return cached === null ? null : this.loadMapping(cached);
      }

      for (const name of ["tsconfig.json", "jsconfig.json"]) {
        const candidate = path.join(dir, name);
        if (this.configFileExists(candidate)) {
          this.configForDir.set(normalizedDir, candidate);
          // Also remember for parent lookups that land here later.
          return this.loadMapping(candidate);
        }
      }

      if (path.resolve(dir) === path.resolve(root)) {
        this.configForDir.set(normalizedDir, null);
        return null;
      }
      const parent = path.dirname(dir);
      if (parent === dir) {
        this.configForDir.set(normalizedDir, null);
        return null;
      }
      // Stop if we would leave the repository.
      const rel = path.relative(root, parent);
      if (rel.startsWith("..") || path.isAbsolute(rel)) {
        this.configForDir.set(normalizedDir, null);
        return null;
      }
      dir = parent;
    }
  }

  private configFileExists(absolutePath: string): boolean {
    if (this.snapshot !== undefined) {
      const relative = this.toSnapshotKey(absolutePath);
      return relative !== undefined && this.snapshot.files.has(relative);
    }
    return ts.sys.fileExists(absolutePath);
  }

  private toSnapshotKey(absolutePath: string): string | undefined {
    const relative = path.relative(this.repositoryRoot, path.resolve(absolutePath));
    if (relative.startsWith("..") || path.isAbsolute(relative)) {
      return undefined;
    }
    return relative.split(path.sep).join("/");
  }

  private snapshotHost(): ts.ParseConfigHost {
    return {
      useCaseSensitiveFileNames: true,
      readDirectory: () => [],
      fileExists: (fileName) => this.configFileExists(fileName),
      readFile: (fileName) => {
        const relative = this.toSnapshotKey(fileName);
        if (relative === undefined) {
          return undefined;
        }
        return this.snapshot?.files.get(relative);
      },
    };
  }

  private loadMapping(configPath: string): PathMapping | null {
    const normalized = path.resolve(configPath);
    const cached = this.mappingByConfig.get(normalized);
    if (cached !== undefined) {
      return cached;
    }

    let configObject: unknown;
    if (this.snapshot !== undefined) {
      const relative = this.toSnapshotKey(normalized);
      const text = relative === undefined ? undefined : this.snapshot.files.get(relative);
      if (text === undefined) {
        this.mappingByConfig.set(normalized, null);
        return null;
      }
      const parsedJson = ts.parseConfigFileTextToJson(normalized, text);
      if (parsedJson.error !== undefined || parsedJson.config === undefined) {
        this.mappingByConfig.set(normalized, null);
        return null;
      }
      configObject = parsedJson.config;
    } else {
      const read = ts.readConfigFile(normalized, ts.sys.readFile);
      if (read.error !== undefined || read.config === undefined) {
        this.mappingByConfig.set(normalized, null);
        return null;
      }
      configObject = read.config;
    }

    const configDir = path.dirname(normalized);
    const host = this.snapshot !== undefined ? this.snapshotHost() : ts.sys;
    const parsed = ts.parseJsonConfigFileContent(
      configObject,
      host,
      configDir,
      undefined,
      normalized,
    );

    const paths = parsed.options.paths;
    if (paths === undefined || Object.keys(paths).length === 0) {
      // Still cache an empty mapping so nearest-config discovery is stable,
      // but alias resolution will no-op.
      const empty: PathMapping = {
        configPath: normalized,
        baseUrl: resolveBaseUrl(parsed.options, configDir),
        exact: new Map(),
        patterns: [],
      };
      this.mappingByConfig.set(normalized, empty);
      return empty;
    }

    const baseUrl = resolveBaseUrl(parsed.options, configDir);
    const exact = new Map<string, string[]>();
    const patterns: PathMapping["patterns"] = [];

    for (const [key, targets] of Object.entries(paths)) {
      if (!Array.isArray(targets) || targets.length === 0) {
        continue;
      }
      const absoluteTargets = targets.map((target) =>
        path.resolve(baseUrl, target.replaceAll("\\", "/")),
      );
      const starCount = key.split("*").length - 1;
      if (starCount > 1) {
        continue;
      }
      if (starCount === 0) {
        exact.set(key, absoluteTargets);
        continue;
      }
      const pattern = parsePathPattern(key);
      if (pattern === undefined) {
        continue;
      }
      patterns.push({
        prefix: pattern.prefix,
        suffix: pattern.suffix,
        targets: absoluteTargets,
      });
    }

    // Prefer longer prefixes when multiple patterns could match.
    patterns.sort(
      (a, b) => b.prefix.length + b.suffix.length - (a.prefix.length + a.suffix.length),
    );

    const mapping: PathMapping = {
      configPath: normalized,
      baseUrl,
      exact,
      patterns,
    };
    this.mappingByConfig.set(normalized, mapping);
    return mapping;
  }
}

function isTsconfigLikePath(repositoryRelativePath: string): boolean {
  const base = path.posix.basename(repositoryRelativePath.replaceAll("\\", "/"));
  return (
    base === "tsconfig.json" ||
    base === "jsconfig.json" ||
    /^tsconfig\..+\.json$/i.test(base) ||
    /^jsconfig\..+\.json$/i.test(base)
  );
}

function extendsSpecifiers(config: unknown): string[] {
  if (typeof config !== "object" || config === null || Array.isArray(config)) {
    return [];
  }
  const value = (config as Record<string, unknown>)["extends"];
  if (typeof value === "string" && value.trim().length > 0) {
    return [value.trim()];
  }
  if (Array.isArray(value)) {
    return value.filter(
      (entry): entry is string => typeof entry === "string" && entry.trim().length > 0,
    );
  }
  return [];
}

function isNodeModulesPath(repositoryRelativePath: string): boolean {
  return repositoryRelativePath.replaceAll("\\", "/").split("/").includes("node_modules");
}

function resolvePackageExtends(
  repositoryRoot: string,
  configRelativePath: string,
  specifier: string,
): string | undefined {
  const require = createRequire(path.join(repositoryRoot, configRelativePath));
  const attempts = [specifier];
  if (!specifier.toLowerCase().endsWith(".json")) {
    attempts.push(`${specifier}.json`, `${specifier}/tsconfig.json`);
  }
  for (const attempt of attempts) {
    try {
      const resolved = require.resolve(attempt);
      const relative = path.relative(repositoryRoot, resolved).replaceAll("\\", "/");
      if (relative.startsWith("..") || path.isAbsolute(relative)) {
        return undefined;
      }
      return relative;
    } catch {
      // try next candidate
    }
  }
  return undefined;
}

function resolveExtendsTarget(
  repositoryRoot: string,
  configRelativePath: string,
  specifier: string,
): string | undefined {
  const relative = resolveRelativeExtends(repositoryRoot, configRelativePath, specifier);
  if (relative !== undefined) {
    return relative;
  }
  return resolvePackageExtends(repositoryRoot, configRelativePath, specifier);
}

function resolveRelativeExtends(
  repositoryRoot: string,
  configRelativePath: string,
  specifier: string,
): string | undefined {
  const trimmed = specifier.trim().replaceAll("\\", "/");
  if (!(trimmed.startsWith("./") || trimmed.startsWith("../"))) {
    return undefined;
  }
  const configDir = path.posix.dirname(configRelativePath.replaceAll("\\", "/"));
  const joined = path.posix.normalize(path.posix.join(configDir === "." ? "" : configDir, trimmed));
  const candidates = joined.toLowerCase().endsWith(".json") ? [joined] : [joined, `${joined}.json`];
  for (const candidate of candidates) {
    try {
      return normalizeRepositoryRelativePath(repositoryRoot, candidate);
    } catch {
      // try next candidate
    }
  }
  return undefined;
}

async function loadSnapshotTsconfigs(
  content: FileContentProvider,
  explicitTsconfig: string | undefined,
): Promise<SnapshotTsconfigStore> {
  const files = new Map<string, string>();
  const queue: string[] = [];
  const seen = new Set<string>();

  const enqueue = (repositoryRelativePath: string): void => {
    const normalized = repositoryRelativePath.replaceAll("\\", "/");
    if (normalized.length === 0 || seen.has(normalized)) {
      return;
    }
    seen.add(normalized);
    queue.push(normalized);
  };

  for (const filePath of await listSnapshotFiles(content)) {
    if (isTsconfigLikePath(filePath)) {
      enqueue(filePath);
    }
  }
  if (explicitTsconfig !== undefined && explicitTsconfig.trim().length > 0) {
    enqueue(explicitTsconfig);
  }

  while (queue.length > 0) {
    const relative = queue.shift();
    if (relative === undefined) {
      break;
    }
    let text: string | undefined;
    const read = await content.readText(relative);
    if (read.ok) {
      text = read.content;
    } else if (isNodeModulesPath(relative)) {
      // Package tsconfig files are usually gitignored. Read JSON from local
      // node_modules only; never execute package code.
      try {
        text = await readFile(path.join(content.repositoryRoot, relative), "utf8");
      } catch {
        text = undefined;
      }
    }
    if (text === undefined) {
      continue;
    }
    files.set(relative, text);
    const parsed = ts.parseConfigFileTextToJson(relative, text);
    if (parsed.config === undefined) {
      continue;
    }
    for (const specifier of extendsSpecifiers(parsed.config)) {
      const resolved = resolveExtendsTarget(content.repositoryRoot, relative, specifier);
      if (resolved !== undefined) {
        enqueue(resolved);
      }
    }
  }

  return { files };
}

/**
 * Parse a tsconfig `paths` key with a single `*` wildcard.
 * Exact keys (no `*`) return undefined.
 */
function parsePathPattern(key: string): { prefix: string; suffix: string } | undefined {
  const star = key.indexOf("*");
  if (star < 0) {
    return undefined;
  }
  if (key.indexOf("*", star + 1) >= 0) {
    // Multiple wildcards are unsupported; treat as non-matching pattern.
    return undefined;
  }
  return {
    prefix: key.slice(0, star),
    suffix: key.slice(star + 1),
  };
}

function resolveBaseUrl(options: ts.CompilerOptions, configDir: string): string {
  if (typeof options.baseUrl === "string" && options.baseUrl.length > 0) {
    return path.resolve(configDir, options.baseUrl);
  }
  return configDir;
}

function toRepoRelative(repositoryRoot: string, absolutePath: string): string | undefined {
  const relative = path.relative(repositoryRoot, absolutePath).replaceAll("\\", "/");
  if (relative.startsWith("../") || path.isAbsolute(relative) || relative === "..") {
    return undefined;
  }
  if (relative.startsWith("./")) {
    return relative.slice(2);
  }
  return relative;
}

/**
 * Read optional `languages.typescript.tsconfig` from normalized Axiomlet config.
 */
export function explicitTsconfigFromLanguages(
  languages: Record<string, unknown> | undefined,
): string | undefined {
  if (languages === undefined) {
    return undefined;
  }
  const typescript = languages["typescript"];
  if (typeof typescript !== "object" || typescript === null || Array.isArray(typescript)) {
    return undefined;
  }
  const tsconfig = (typescript as Record<string, unknown>)["tsconfig"];
  if (typeof tsconfig !== "string" || tsconfig.trim().length === 0) {
    return undefined;
  }
  return tsconfig.trim().replaceAll("\\", "/");
}
