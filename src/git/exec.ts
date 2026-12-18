import { spawn } from "node:child_process";

export class GitError extends Error {
  readonly exitCode: number | null;
  readonly stderr: string;

  constructor(message: string, exitCode: number | null, stderr: string) {
    super(message);
    this.name = "GitError";
    this.exitCode = exitCode;
    this.stderr = stderr;
  }
}

/** Git subcommands that only read repository state. */
const READ_ONLY_SUBCOMMANDS = new Set([
  "rev-parse",
  "diff",
  "ls-files",
  "ls-tree",
  "status",
  "show-ref",
  "log",
  "show",
  "cat-file",
]);

export interface RunGitOptions {
  cwd: string;
  args: string[];
  /** When true, empty stdout on success is fine (default true). */
  allowEmpty?: boolean;
}

export interface RunGitBytesOptions {
  cwd: string;
  args: string[];
  /** When true, empty stdout on success is fine (default true). */
  allowEmpty?: boolean;
  /**
   * When true, resolve with stdout/stderr/exitCode even if exit code is non-zero.
   * Used for existence probes (`cat-file -e`) and optional blob reads.
   */
  allowFailure?: boolean;
}

export interface RunGitBytesResult {
  stdout: Buffer;
  stderr: string;
  exitCode: number;
}

function assertReadOnlyArgs(args: string[]): void {
  const subcommand = args[0];
  if (subcommand === undefined || !READ_ONLY_SUBCOMMANDS.has(subcommand)) {
    throw new GitError(
      `Refusing to run non-read-only git command: ${subcommand ?? "(none)"}`,
      null,
      "",
    );
  }
}

/**
 * Run a read-only git command and return raw stdout bytes.
 * Never invokes mutating git operations.
 */
export async function runGitBytes(options: RunGitBytesOptions): Promise<RunGitBytesResult> {
  assertReadOnlyArgs(options.args);

  return await new Promise<RunGitBytesResult>((resolve, reject) => {
    const child = spawn("git", options.args, {
      cwd: options.cwd,
      env: {
        ...process.env,
        GIT_OPTIONAL_LOCKS: "1",
        GIT_TERMINAL_PROMPT: "0",
        GIT_PAGER: "cat",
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
      reject(
        new GitError(
          `Failed to spawn git: ${error.message}. Is git installed and on PATH?`,
          null,
          "",
        ),
      );
    });

    child.on("close", (code) => {
      const stdout = Buffer.concat(stdoutChunks);
      const stderr = Buffer.concat(stderrChunks).toString("utf8").trim();
      const exitCode = code ?? 1;
      if (exitCode !== 0 && options.allowFailure !== true) {
        reject(
          new GitError(
            stderr.length > 0
              ? `git ${options.args.join(" ")} failed: ${stderr}`
              : `git ${options.args.join(" ")} failed with exit code ${exitCode}`,
            exitCode,
            stderr,
          ),
        );
        return;
      }
      if (exitCode === 0 && stdout.length === 0 && options.allowEmpty === false) {
        reject(
          new GitError(`git ${options.args.join(" ")} returned empty output`, exitCode, stderr),
        );
        return;
      }
      resolve({ stdout, stderr, exitCode });
    });
  });
}

/**
 * Run a read-only git command. Never invokes mutating git operations.
 */
export async function runGit(options: RunGitOptions): Promise<string> {
  const result = await runGitBytes(options);
  return result.stdout.toString("utf8");
}
