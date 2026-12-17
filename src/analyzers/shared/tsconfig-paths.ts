import path from "node:path";
import ts from "typescript";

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
}

/**
 * Resolve path aliases from TypeScript/JavaScript config `compilerOptions.paths`.
 * Caches per config file. Never executes repository source.
 */
export class PathResolver {
  private readonly repositoryRoot: string;
  private readonly explicitTsconfig: string | undefined;
  private readonly mappingByConfig = new Map<string, PathMapping | null>();
  private readonly configForDir = new Map<string, string | null>();

  constructor(options: PathResolverOptions) {
    this.repositoryRoot = path.resolve(options.repositoryRoot);
    this.explicitTsconfig =
      options.explicitTsconfig !== undefined && options.explicitTsconfig.trim().length > 0
        ? options.explicitTsconfig.replaceAll("\\", "/")
        : undefined;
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
      const star = specifier.slice(
        pattern.prefix.length,
        specifier.length - pattern.suffix.length,
      );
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
      return this.loadMapping(
        path.resolve(this.repositoryRoot, this.explicitTsconfig),
      );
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
        if (ts.sys.fileExists(candidate)) {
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

  private loadMapping(configPath: string): PathMapping | null {
    const normalized = path.resolve(configPath);
    const cached = this.mappingByConfig.get(normalized);
    if (cached !== undefined) {
      return cached;
    }

    const read = ts.readConfigFile(normalized, ts.sys.readFile);
    if (read.error !== undefined || read.config === undefined) {
      this.mappingByConfig.set(normalized, null);
      return null;
    }

    const configDir = path.dirname(normalized);
    const parsed = ts.parseJsonConfigFileContent(
      read.config,
      ts.sys,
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

function resolveBaseUrl(
  options: ts.CompilerOptions,
  configDir: string,
): string {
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
