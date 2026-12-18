import { spawn } from "node:child_process";
import path from "node:path";
import type { AnalyzerDiagnostic } from "../types.js";
import { joinUnderDir } from "../shared/package-path.js";
import { rustModuleDirectory } from "./extract.js";

/** Well-known crates that are never workspace packages. */
const BUILTIN_CRATES = new Set(["std", "core", "alloc", "proc_macro", "test"]);

export interface CargoMetadataRunnerResult {
  exitCode: number;
  stdout: string;
  stderr: string;
}

export interface CargoMetadataSpawnFailure {
  spawnError: string;
}

/**
 * Injectable runner for `cargo metadata` (tests mock this; production spawns cargo).
 */
export type CargoMetadataRunner = (options: {
  cwd: string;
  args: readonly string[];
}) => Promise<CargoMetadataRunnerResult | CargoMetadataSpawnFailure>;

export interface CargoPackageInfo {
  name: string;
  /** Repository-relative manifest path. */
  manifestPath: string;
  /** Repository-relative lib target `src_path`, when present. */
  libSrcPath?: string;
  /** All target source paths (repo-relative) for ownership checks. */
  targetSrcPaths: string[];
}

export interface CargoMetadataSuccess {
  ok: true;
  /** Repository-relative workspace root ("" for repository root). */
  workspaceRoot: string;
  packages: CargoPackageInfo[];
  packagesByName: Map<string, CargoPackageInfo>;
}

export interface CargoMetadataFailure {
  ok: false;
  diagnostic: AnalyzerDiagnostic;
}

export type CargoMetadataLoadResult = CargoMetadataSuccess | CargoMetadataFailure;

interface CargoMetadataJson {
  packages?: unknown;
  workspace_root?: unknown;
}

interface CargoPackageJson {
  name?: unknown;
  manifest_path?: unknown;
  targets?: unknown;
}

interface CargoTargetJson {
  kind?: unknown;
  src_path?: unknown;
}

/**
 * Default offline cargo metadata invocation. Never downloads crates.
 */
export async function defaultCargoMetadataRunner(options: {
  cwd: string;
  args: readonly string[];
}): Promise<CargoMetadataRunnerResult | CargoMetadataSpawnFailure> {
  return await new Promise((resolve) => {
    const child = spawn("cargo", [...options.args], {
      cwd: options.cwd,
      env: {
        ...process.env,
        CARGO_TERM_COLOR: "never",
        // Discourage any network helper prompts.
        CARGO_NET_OFFLINE: "true",
      },
      stdio: ["ignore", "pipe", "pipe"],
    });

    const stdoutChunks: Buffer[] = [];
    const stderrChunks: Buffer[] = [];

    child.stdout.on("data", (chunk: Buffer) => {
      stdoutChunks.push(chunk);
    });
    child.stderr.on("data", (chunk: Buffer) => {
      stderrChunks.push(chunk);
    });

    child.on("error", (error) => {
      resolve({
        spawnError:
          error instanceof Error ? error.message : `Failed to spawn cargo: ${String(error)}`,
      });
    });

    child.on("close", (code) => {
      resolve({
        exitCode: code ?? 1,
        stdout: Buffer.concat(stdoutChunks).toString("utf8"),
        stderr: Buffer.concat(stderrChunks).toString("utf8").trim(),
      });
    });
  });
}

function toRepoRelative(repositoryRoot: string, absolutePath: string): string | undefined {
  const root = path.resolve(repositoryRoot);
  const absolute = path.resolve(absolutePath);
  const relative = path.relative(root, absolute);
  if (relative.startsWith("..") || path.isAbsolute(relative)) {
    return undefined;
  }
  return relative.split(path.sep).join("/");
}

function parsePackages(
  repositoryRoot: string,
  parsed: CargoMetadataJson,
): CargoPackageInfo[] | undefined {
  if (!Array.isArray(parsed.packages)) {
    return undefined;
  }
  const packages: CargoPackageInfo[] = [];
  for (const entry of parsed.packages) {
    if (typeof entry !== "object" || entry === null || Array.isArray(entry)) {
      continue;
    }
    const record = entry as CargoPackageJson;
    if (typeof record.name !== "string" || record.name.length === 0) {
      continue;
    }
    if (typeof record.manifest_path !== "string" || record.manifest_path.length === 0) {
      continue;
    }
    const manifestPath = toRepoRelative(repositoryRoot, record.manifest_path);
    if (manifestPath === undefined) {
      continue;
    }
    const targetSrcPaths: string[] = [];
    let libSrcPath: string | undefined;
    if (Array.isArray(record.targets)) {
      for (const target of record.targets) {
        if (typeof target !== "object" || target === null || Array.isArray(target)) {
          continue;
        }
        const targetRecord = target as CargoTargetJson;
        if (typeof targetRecord.src_path !== "string" || targetRecord.src_path.length === 0) {
          continue;
        }
        const srcPath = toRepoRelative(repositoryRoot, targetRecord.src_path);
        if (srcPath === undefined) {
          continue;
        }
        targetSrcPaths.push(srcPath);
        const kinds = Array.isArray(targetRecord.kind)
          ? targetRecord.kind.filter((kind): kind is string => typeof kind === "string")
          : [];
        if (kinds.includes("lib") && libSrcPath === undefined) {
          libSrcPath = srcPath;
        }
      }
    }
    packages.push({
      name: record.name,
      manifestPath,
      ...(libSrcPath !== undefined ? { libSrcPath } : {}),
      targetSrcPaths,
    });
  }
  return packages;
}

/**
 * Load workspace/package roots via `cargo metadata --no-deps --offline`.
 * Falls back is the caller's job; this only reports success or a diagnostic.
 */
export async function loadCargoMetadata(options: {
  repositoryRoot: string;
  /** Directory that contains the Cargo.toml to query (absolute or repo-relative). */
  manifestDir: string;
  runner?: CargoMetadataRunner;
}): Promise<CargoMetadataLoadResult> {
  const runner = options.runner ?? defaultCargoMetadataRunner;
  const cwd = path.isAbsolute(options.manifestDir)
    ? options.manifestDir
    : path.resolve(options.repositoryRoot, options.manifestDir);

  const result = await runner({
    cwd,
    args: ["metadata", "--no-deps", "--offline", "--format-version", "1"],
  });

  if ("spawnError" in result) {
    return {
      ok: false,
      diagnostic: {
        message: `Cargo metadata unavailable (${result.spawnError}); using level-1 syntax-aware resolution only.`,
        severity: "warning",
      },
    };
  }

  if (result.exitCode !== 0) {
    const detail =
      result.stderr.length > 0
        ? result.stderr
        : `cargo metadata exited with code ${result.exitCode}`;
    return {
      ok: false,
      diagnostic: {
        message: `cargo metadata --offline failed (${detail}); using level-1 syntax-aware resolution only.`,
        severity: "warning",
      },
    };
  }

  let parsed: CargoMetadataJson;
  try {
    parsed = JSON.parse(result.stdout) as CargoMetadataJson;
  } catch {
    return {
      ok: false,
      diagnostic: {
        message:
          "cargo metadata returned invalid JSON; using level-1 syntax-aware resolution only.",
        severity: "warning",
      },
    };
  }

  const packages = parsePackages(options.repositoryRoot, parsed);
  if (packages === undefined) {
    return {
      ok: false,
      diagnostic: {
        message:
          "cargo metadata JSON missing packages; using level-1 syntax-aware resolution only.",
        severity: "warning",
      },
    };
  }

  let workspaceRoot = "";
  if (typeof parsed.workspace_root === "string" && parsed.workspace_root.length > 0) {
    const relative = toRepoRelative(options.repositoryRoot, parsed.workspace_root);
    if (relative !== undefined) {
      workspaceRoot = relative;
    }
  }

  const packagesByName = new Map<string, CargoPackageInfo>();
  for (const pkg of packages) {
    packagesByName.set(pkg.name, pkg);
  }

  return {
    ok: true,
    workspaceRoot,
    packages,
    packagesByName,
  };
}

/**
 * Read optional `languages.rust.cargoMetadata` (default true when unset).
 */
export function cargoMetadataEnabledFromLanguages(
  languages: Record<string, unknown> | undefined,
): boolean {
  if (languages === undefined) {
    return true;
  }
  const rust = languages["rust"];
  if (typeof rust !== "object" || rust === null || Array.isArray(rust)) {
    return true;
  }
  const value = (rust as Record<string, unknown>)["cargoMetadata"];
  if (value === false) {
    return false;
  }
  return true;
}

/**
 * Find a directory (repo-relative) containing Cargo.toml, preferring repository root
 * then walking up from the first analyzed file.
 */
export async function findCargoManifestDir(options: {
  repositoryRoot: string;
  filePaths: readonly string[];
  exists: (repoRelativePath: string) => Promise<boolean>;
}): Promise<string | undefined> {
  if (await options.exists("Cargo.toml")) {
    return "";
  }
  for (const filePath of options.filePaths) {
    const normalized = filePath.replaceAll("\\", "/");
    let current = path.posix.dirname(normalized);
    while (true) {
      const candidate =
        current === "." || current === "" ? "Cargo.toml" : path.posix.join(current, "Cargo.toml");
      if (await options.exists(candidate)) {
        return current === "." ? "" : current;
      }
      if (current === "." || current === "") {
        break;
      }
      const parent = path.posix.dirname(current);
      if (parent === current) {
        break;
      }
      current = parent;
    }
  }
  return undefined;
}

/**
 * Package that owns a source file, if any.
 */
export function packageOwningFile(
  metadata: CargoMetadataSuccess,
  filePath: string,
): CargoPackageInfo | undefined {
  const normalized = filePath.replaceAll("\\", "/");
  for (const pkg of metadata.packages) {
    for (const target of pkg.targetSrcPaths) {
      if (normalized === target) {
        return pkg;
      }
      const targetDir = rustModuleDirectory(target);
      if (
        targetDir.length > 0 &&
        (normalized === targetDir || normalized.startsWith(`${targetDir}/`))
      ) {
        return pkg;
      }
    }
    const manifestDir = path.posix.dirname(pkg.manifestPath);
    if (manifestDir !== "." && normalized.startsWith(`${manifestDir}/`)) {
      return pkg;
    }
    if (manifestDir === "." || pkg.manifestPath === "Cargo.toml") {
      if (!normalized.includes("/") || normalized.startsWith("src/")) {
        return pkg;
      }
    }
  }
  return undefined;
}

/**
 * Crate module root directory for resolving `crate::` paths from a file.
 */
export function crateRootDirectory(
  metadata: CargoMetadataSuccess,
  filePath: string,
): string | undefined {
  const pkg = packageOwningFile(metadata, filePath);
  if (pkg === undefined) {
    return undefined;
  }
  const normalized = filePath.replaceAll("\\", "/");
  for (const target of pkg.targetSrcPaths) {
    if (normalized === target) {
      return rustModuleDirectory(target);
    }
    const targetDir = rustModuleDirectory(target);
    if (
      targetDir.length > 0 &&
      (normalized === targetDir || normalized.startsWith(`${targetDir}/`))
    ) {
      return targetDir;
    }
  }
  if (pkg.libSrcPath !== undefined) {
    return rustModuleDirectory(pkg.libSrcPath);
  }
  return undefined;
}

/**
 * Build module file candidates under a crate/module root for a `::`-separated path.
 * Deepest paths first, then shorter prefixes (item names are not modules).
 */
export function rustPathModuleCandidates(
  rootDir: string,
  pathSegments: readonly string[],
): string[] {
  if (pathSegments.length === 0) {
    return [];
  }
  const candidates: string[] = [];
  const seen = new Set<string>();
  const push = (value: string | undefined): void => {
    if (value === undefined || seen.has(value)) {
      return;
    }
    seen.add(value);
    candidates.push(value);
  };

  for (let len = pathSegments.length; len >= 1; len -= 1) {
    const parts = pathSegments.slice(0, len);
    const joined = joinUnderDir(rootDir === "" ? "." : rootDir, parts.join("/"));
    if (joined === undefined) {
      continue;
    }
    push(`${joined}.rs`);
    push(`${joined}/mod.rs`);
  }
  return candidates;
}

/**
 * Resolve a `use` / `extern crate` specifier using cargo package roots when possible.
 * Returns candidate paths (may be empty); callers still fall back to level-1 candidates.
 */
export function resolveWithCargoMetadata(
  specifier: string,
  filePath: string,
  metadata: CargoMetadataSuccess,
): string[] {
  const segments = specifier.split("::").filter((part) => part.length > 0);
  if (segments.length === 0) {
    return [];
  }

  const first = segments[0] ?? "";
  if (first === "self" || first === "super") {
    return [];
  }

  if (first === "crate") {
    const rootDir = crateRootDirectory(metadata, filePath);
    if (rootDir === undefined) {
      return [];
    }
    const rest = segments.slice(1);
    if (rest.length === 0) {
      const pkg = packageOwningFile(metadata, filePath);
      return pkg?.libSrcPath !== undefined ? [pkg.libSrcPath] : [];
    }
    return rustPathModuleCandidates(rootDir, rest);
  }

  if (BUILTIN_CRATES.has(first)) {
    return [];
  }

  const pkg = metadata.packagesByName.get(first);
  if (pkg === undefined) {
    return [];
  }
  if (pkg.libSrcPath === undefined) {
    return [];
  }
  const rest = segments.slice(1);
  if (rest.length === 0) {
    return [pkg.libSrcPath];
  }
  return rustPathModuleCandidates(rustModuleDirectory(pkg.libSrcPath), rest);
}
