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
  "status",
  "show-ref",
  "log",
]);

export interface RunGitOptions {
  cwd: string;
  args: string[];
  /** When true, empty stdout on success is fine (default true). */
  allowEmpty?: boolean;
}

/**
 * Run a read-only git command. Never invokes mutating git operations.
 */
export async function runGit(options: RunGitOptions): Promise<string> {
  const subcommand = options.args[0];
  if (subcommand === undefined || !READ_ONLY_SUBCOMMANDS.has(subcommand)) {
    throw new GitError(
      `Refusing to run non-read-only git command: ${subcommand ?? "(none)"}`,
      null,
      "",
    );
  }

  return await new Promise<string>((resolve, reject) => {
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
      const stdout = Buffer.concat(stdoutChunks).toString("utf8");
      const stderr = Buffer.concat(stderrChunks).toString("utf8").trim();
      if (code !== 0) {
        reject(
          new GitError(
            stderr.length > 0
              ? `git ${options.args.join(" ")} failed: ${stderr}`
              : `git ${options.args.join(" ")} failed with exit code ${code}`,
            code,
            stderr,
          ),
        );
        return;
      }
      resolve(stdout);
    });
  });
}
