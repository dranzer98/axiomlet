import { chmod, mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises";
import { spawn } from "node:child_process";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { parse as parseYaml } from "yaml";

const repoRoot = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "..");

interface ActionManifest {
  runs: {
    steps: Array<{
      name?: string;
      run?: string;
      env?: Record<string, string>;
      "working-directory"?: string;
    }>;
  };
}

async function loadManifest(relativePath: string): Promise<ActionManifest> {
  const text = await readFile(path.join(repoRoot, relativePath), "utf8");
  return parseYaml(text) as ActionManifest;
}

function runBlocks(manifest: ActionManifest): string[] {
  return manifest.runs.steps
    .map((step) => step.run)
    .filter((run): run is string => typeof run === "string");
}

async function writeFakeBin(dir: string, name: string, logPath: string): Promise<void> {
  const script = `#!/usr/bin/env bash
set -euo pipefail
python3 - "$0" "$@" <<'PY' >> "${logPath}"
import json, sys
print(json.dumps({"bin": sys.argv[1], "argv": sys.argv[2:]}))
PY
`;
  const target = path.join(dir, name);
  await writeFile(target, script, "utf8");
  await chmod(target, 0o755);
}

async function runBash(
  script: string,
  env: NodeJS.ProcessEnv,
  cwd: string,
): Promise<{ code: number | null; stdout: string; stderr: string }> {
  return await new Promise((resolve, reject) => {
    const child = spawn("bash", ["-c", script], {
      cwd,
      env: { ...process.env, ...env },
    });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (chunk: Buffer) => {
      stdout += chunk.toString("utf8");
    });
    child.stderr.on("data", (chunk: Buffer) => {
      stderr += chunk.toString("utf8");
    });
    child.on("error", reject);
    child.on("close", (code) => resolve({ code, stdout, stderr }));
  });
}

async function parseExtraArgs(
  raw: string,
): Promise<{ code: number | null; tokens: string[]; stderr: string }> {
  return await new Promise((resolve, reject) => {
    const child = spawn("python3", [path.join(repoRoot, "parse-action-extra-args.py")], {
      env: {
        ...process.env,
        AXIOMLET_INPUT_ARGS: raw,
      },
    });
    const chunks: Buffer[] = [];
    let stderr = "";
    child.stdout.on("data", (chunk: Buffer) => chunks.push(chunk));
    child.stderr.on("data", (chunk: Buffer) => {
      stderr += chunk.toString("utf8");
    });
    child.on("error", reject);
    child.on("close", (code) => {
      const tokens = Buffer.concat(chunks)
        .toString("utf8")
        .split("\0")
        .filter((token) => token.length > 0);
      resolve({ code, tokens, stderr });
    });
  });
}

function parseArgvLog(log: string): string[] {
  return log
    .trim()
    .split("\n")
    .filter((line) => line.length > 0)
    .flatMap((line) => (JSON.parse(line) as { argv: string[] }).argv);
}

const HOSTILE_VALUES: Array<{ name: string; value: string }> = [
  { name: "double quotes", value: 'main"; echo INJECTED; echo "' },
  { name: "single quotes", value: "main'; echo INJECTED; echo '" },
  { name: "semicolons", value: "main; echo INJECTED" },
  { name: "command substitution", value: "main$(echo INJECTED)" },
  { name: "backticks", value: "main`echo INJECTED`" },
  { name: "newlines", value: "main\necho INJECTED" },
  { name: "spaces", value: "origin/feature branch" },
  { name: "wildcards", value: "*" },
  { name: "leading dashes", value: "-evil" },
  { name: "empty values", value: "" },
];

const HOSTILE_ARG_TOKENS: Record<string, string[]> = {
  "double quotes": ["main; echo INJECTED; echo "],
  "single quotes": ["main; echo INJECTED; echo "],
  semicolons: ["main;", "echo", "INJECTED"],
  "command substitution": ["main$(echo", "INJECTED)"],
  backticks: ["main`echo", "INJECTED`"],
  newlines: ["main", "echo", "INJECTED"],
  spaces: ["origin/feature", "branch"],
  wildcards: ["*"],
  "leading dashes": ["-evil"],
  "empty values": [],
};

describe("GitHub Action shell injection hardening", () => {
  it("does not interpolate inputs into run block source in either manifest", async () => {
    for (const relative of ["action.yml", "action/action.yml"]) {
      const manifest = await loadManifest(relative);
      for (const run of runBlocks(manifest)) {
        expect(run).not.toMatch(/\$\{\{\s*inputs\./);
        expect(run).not.toMatch(/\$\{\{\s*github\./);
      }
      for (const step of manifest.runs.steps) {
        if (step.run === undefined) {
          continue;
        }
        expect(step.env).toBeDefined();
      }
    }
  });

  it("keeps working-directory as an Actions field, not shell source", async () => {
    // working-directory is evaluated by GitHub Actions before the step starts.
    // The bash -c harness cannot apply that field, so this test only checks
    // that both manifests keep a hostile value out of run: source.
    for (const relative of ["action.yml", "action/action.yml"]) {
      const text = await readFile(path.join(repoRoot, relative), "utf8");
      const manifest = await loadManifest(relative);
      expect(text).toContain("working-directory: ${{ inputs.working-directory }}");
      const check = manifest.runs.steps.find((step) => step.name === "Run axiomlet check");
      expect(check?.["working-directory"]).toBe("${{ inputs.working-directory }}");
      for (const run of runBlocks(manifest)) {
        expect(run).not.toMatch(/working-directory/);
        expect(run).not.toMatch(/AXIOMLET_INPUT_WORKING_DIRECTORY/);
      }
    }
  });

  it("keeps parse-action-extra-args.py identical in both Action locations", async () => {
    const root = await readFile(path.join(repoRoot, "parse-action-extra-args.py"), "utf8");
    const nested = await readFile(
      path.join(repoRoot, "action", "parse-action-extra-args.py"),
      "utf8",
    );
    expect(nested).toBe(root);
  });

  it("parses extra args with POSIX quoting and no globbing", async () => {
    const result = await parseExtraArgs('--profile "strict mode" --baseline ./file\\ name.json');
    expect(result.code).toBe(0);
    expect(result.tokens).toEqual(["--profile", "strict mode", "--baseline", "./file name.json"]);
  });

  it("parses hostile extra args as argv tokens and rejects unclosed quotes", async () => {
    for (const hostile of HOSTILE_VALUES) {
      const result = await parseExtraArgs(hostile.value);
      expect(result.code).toBe(0);
      const expected = HOSTILE_ARG_TOKENS[hostile.name];
      expect(expected).toBeDefined();
      expect(result.tokens).toEqual(expected);
    }

    const unclosedDouble = await parseExtraArgs('"unclosed');
    expect(unclosedDouble.code).toBe(2);
    expect(unclosedDouble.stderr).toMatch(/could not parse Action input args/i);

    const unclosedSingle = await parseExtraArgs("'unclosed");
    expect(unclosedSingle.code).toBe(2);
    expect(unclosedSingle.stderr).toMatch(/could not parse Action input args/i);
  });

  for (const manifestPath of ["action.yml", "action/action.yml"]) {
    describe(manifestPath, () => {
      it("passes hostile input values as argv and never executes extra commands", async () => {
        const manifest = await loadManifest(manifestPath);
        const install = manifest.runs.steps.find((step) => step.name === "Install axiomlet")?.run;
        const check = manifest.runs.steps.find((step) => step.name === "Run axiomlet check")?.run;
        expect(install).toBeDefined();
        expect(check).toBeDefined();

        for (const hostile of HOSTILE_VALUES) {
          const work = await mkdtemp(path.join(os.tmpdir(), "axiomlet-action-inject-"));
          const binDir = path.join(work, "bin");
          const logPath = path.join(work, "argv.log");
          const canary = path.join(work, "INJECTED");
          await writeFile(logPath, "", "utf8");
          await writeFile(path.join(work, "placeholder.txt"), "x\n", "utf8");
          await mkdir(binDir, { recursive: true });
          await writeFakeBin(binDir, "npm", logPath);
          await writeFakeBin(binDir, "axiomlet", logPath);

          const payload =
            hostile.value.length === 0 ? "" : `${hostile.value}; touch "${canary}"; echo INJECTED`;

          const env: NodeJS.ProcessEnv = {
            PATH: `${binDir}:${process.env["PATH"] ?? ""}`,
            GITHUB_ACTION_PATH: manifestPath.startsWith("action/")
              ? path.join(repoRoot, "action")
              : repoRoot,
            GITHUB_OUTPUT: path.join(work, "github-output.txt"),
            AXIOMLET_INPUT_PACKAGE_SPEC: payload,
            AXIOMLET_INPUT_VERSION: payload.length > 0 ? payload : "0.4.3",
            AXIOMLET_INPUT_STAGED: "true",
            AXIOMLET_INPUT_BASE: payload,
            AXIOMLET_INPUT_SEVERITY: payload.length > 0 ? payload : "info",
            AXIOMLET_INPUT_BASELINE: payload,
            AXIOMLET_INPUT_POLICY_REF: payload,
            AXIOMLET_INPUT_CONFIG: payload,
            AXIOMLET_INPUT_FORMAT: "human",
            AXIOMLET_INPUT_SARIF_FILE: payload,
            AXIOMLET_INPUT_ARGS: "",
            AXIOMLET_INPUT_FAIL_ON_FINDINGS: "false",
          };
          await writeFile(env["GITHUB_OUTPUT"] ?? "", "", "utf8");

          const installResult = await runBash(install!, env, work);
          expect(installResult.code).toBe(0);
          const checkResult = await runBash(check!, env, work);
          expect(checkResult.code).toBe(0);

          const { access } = await import("node:fs/promises");
          await expect(access(canary)).rejects.toThrow();

          const log = await readFile(logPath, "utf8");
          if (payload.length > 0) {
            const argv = parseArgvLog(log);
            expect(argv).toContain(payload);
          }
        }
      });

      it("fails install when version and package-spec are both empty", async () => {
        const manifest = await loadManifest(manifestPath);
        const install = manifest.runs.steps.find((step) => step.name === "Install axiomlet")?.run;
        expect(install).toBeDefined();

        const work = await mkdtemp(path.join(os.tmpdir(), "axiomlet-action-empty-install-"));
        const binDir = path.join(work, "bin");
        const logPath = path.join(work, "argv.log");
        await mkdir(binDir, { recursive: true });
        await writeFile(logPath, "", "utf8");
        await writeFakeBin(binDir, "npm", logPath);

        const result = await runBash(
          install!,
          {
            PATH: `${binDir}:${process.env["PATH"] ?? ""}`,
            AXIOMLET_INPUT_PACKAGE_SPEC: "",
            AXIOMLET_INPUT_VERSION: "",
          },
          work,
        );
        expect(result.code).toBe(2);
        expect(result.stderr).toMatch(/version and package-spec are both empty/i);
        expect(await readFile(logPath, "utf8")).toBe("");
      });

      it("passes hostile staged, format, and fail-on-findings values as argv", async () => {
        const manifest = await loadManifest(manifestPath);
        const check = manifest.runs.steps.find((step) => step.name === "Run axiomlet check")?.run;
        expect(check).toBeDefined();

        for (const hostile of HOSTILE_VALUES) {
          const work = await mkdtemp(path.join(os.tmpdir(), "axiomlet-action-flags-"));
          const binDir = path.join(work, "bin");
          const logPath = path.join(work, "argv.log");
          const canary = path.join(work, "INJECTED");
          await mkdir(binDir, { recursive: true });
          await writeFile(logPath, "", "utf8");
          await writeFakeBin(binDir, "axiomlet", logPath);

          const payload =
            hostile.value.length === 0 ? "" : `${hostile.value}; touch "${canary}"; echo INJECTED`;

          const env: NodeJS.ProcessEnv = {
            PATH: `${binDir}:${process.env["PATH"] ?? ""}`,
            GITHUB_ACTION_PATH: manifestPath.startsWith("action/")
              ? path.join(repoRoot, "action")
              : repoRoot,
            GITHUB_OUTPUT: path.join(work, "github-output.txt"),
            GITHUB_BASE_REF: "main",
            AXIOMLET_INPUT_STAGED: payload,
            AXIOMLET_INPUT_BASE: "main",
            AXIOMLET_INPUT_SEVERITY: "info",
            AXIOMLET_INPUT_BASELINE: "",
            AXIOMLET_INPUT_POLICY_REF: "",
            AXIOMLET_INPUT_CONFIG: "",
            AXIOMLET_INPUT_FORMAT: payload.length > 0 ? payload : "human",
            AXIOMLET_INPUT_SARIF_FILE: "",
            AXIOMLET_INPUT_ARGS: "",
            AXIOMLET_INPUT_FAIL_ON_FINDINGS: payload.length > 0 ? payload : "false",
          };
          await writeFile(env["GITHUB_OUTPUT"] ?? "", "", "utf8");

          const checkResult = await runBash(check!, env, work);
          expect(checkResult.code).toBe(0);
          const { access } = await import("node:fs/promises");
          await expect(access(canary)).rejects.toThrow();

          const argv = parseArgvLog(await readFile(logPath, "utf8"));
          expect(argv).toContain("--base");
          expect(argv).toContain("main");
          expect(argv).toContain("--format");
          expect(argv).toContain(payload.length > 0 ? payload : "human");
          expect(argv).not.toContain("--staged");
        }
      });

      it("passes a hostile base value as argv on a non-staged check", async () => {
        const manifest = await loadManifest(manifestPath);
        const check = manifest.runs.steps.find((step) => step.name === "Run axiomlet check")?.run;
        expect(check).toBeDefined();

        for (const hostile of HOSTILE_VALUES) {
          const work = await mkdtemp(path.join(os.tmpdir(), "axiomlet-action-base-"));
          const binDir = path.join(work, "bin");
          const logPath = path.join(work, "argv.log");
          const canary = path.join(work, "INJECTED");
          await mkdir(binDir, { recursive: true });
          await writeFile(logPath, "", "utf8");
          await writeFakeBin(binDir, "axiomlet", logPath);

          const payload =
            hostile.value.length === 0 ? "" : `${hostile.value}; touch "${canary}"; echo INJECTED`;

          const env: NodeJS.ProcessEnv = {
            PATH: `${binDir}:${process.env["PATH"] ?? ""}`,
            GITHUB_ACTION_PATH: manifestPath.startsWith("action/")
              ? path.join(repoRoot, "action")
              : repoRoot,
            GITHUB_OUTPUT: path.join(work, "github-output.txt"),
            GITHUB_BASE_REF: "main",
            AXIOMLET_INPUT_STAGED: "false",
            AXIOMLET_INPUT_BASE: payload,
            AXIOMLET_INPUT_SEVERITY: "info",
            AXIOMLET_INPUT_BASELINE: "",
            AXIOMLET_INPUT_POLICY_REF: "",
            AXIOMLET_INPUT_CONFIG: "",
            AXIOMLET_INPUT_FORMAT: "human",
            AXIOMLET_INPUT_SARIF_FILE: "",
            AXIOMLET_INPUT_ARGS: "",
            AXIOMLET_INPUT_FAIL_ON_FINDINGS: "false",
          };
          await writeFile(env["GITHUB_OUTPUT"] ?? "", "", "utf8");

          const checkResult = await runBash(check!, env, work);
          expect(checkResult.code).toBe(0);
          const { access } = await import("node:fs/promises");
          await expect(access(canary)).rejects.toThrow();

          const argv = parseArgvLog(await readFile(logPath, "utf8"));
          expect(argv).toContain("--base");
          expect(argv).not.toContain("--staged");
          if (payload.length > 0) {
            expect(argv).toContain(payload);
          } else {
            expect(argv).toContain("origin/main");
          }
        }
      });

      it("parses hostile extra args as argv tokens without executing them", async () => {
        const manifest = await loadManifest(manifestPath);
        const check = manifest.runs.steps.find((step) => step.name === "Run axiomlet check")?.run;
        expect(check).toBeDefined();

        for (const hostile of HOSTILE_VALUES) {
          const work = await mkdtemp(path.join(os.tmpdir(), "axiomlet-action-args-"));
          const binDir = path.join(work, "bin");
          const logPath = path.join(work, "argv.log");
          const canary = path.join(work, "INJECTED");
          await mkdir(binDir, { recursive: true });
          await writeFile(logPath, "", "utf8");
          await writeFakeBin(binDir, "axiomlet", logPath);

          const payload =
            hostile.value.length === 0 ? "" : `${hostile.value}; touch "${canary}"; echo INJECTED`;

          const env: NodeJS.ProcessEnv = {
            PATH: `${binDir}:${process.env["PATH"] ?? ""}`,
            GITHUB_ACTION_PATH: manifestPath.startsWith("action/")
              ? path.join(repoRoot, "action")
              : repoRoot,
            GITHUB_OUTPUT: path.join(work, "github-output.txt"),
            AXIOMLET_INPUT_STAGED: "true",
            AXIOMLET_INPUT_BASE: "",
            AXIOMLET_INPUT_SEVERITY: "info",
            AXIOMLET_INPUT_BASELINE: "",
            AXIOMLET_INPUT_POLICY_REF: "",
            AXIOMLET_INPUT_CONFIG: "",
            AXIOMLET_INPUT_FORMAT: "human",
            AXIOMLET_INPUT_SARIF_FILE: "",
            AXIOMLET_INPUT_ARGS: payload,
            AXIOMLET_INPUT_FAIL_ON_FINDINGS: "false",
          };
          await writeFile(env["GITHUB_OUTPUT"] ?? "", "", "utf8");

          const parsed = await parseExtraArgs(payload);
          const checkResult = await runBash(check!, env, work);
          const { access } = await import("node:fs/promises");
          await expect(access(canary)).rejects.toThrow();

          if (parsed.code !== 0) {
            expect(checkResult.code).toBe(2);
            continue;
          }

          expect(checkResult.code).toBe(0);
          const argv = parseArgvLog(await readFile(logPath, "utf8"));
          for (const token of parsed.tokens) {
            expect(argv).toContain(token);
          }
        }
      });

      it("fails closed when extra args cannot be parsed", async () => {
        const manifest = await loadManifest(manifestPath);
        const check = manifest.runs.steps.find((step) => step.name === "Run axiomlet check")?.run;
        expect(check).toBeDefined();

        const work = await mkdtemp(path.join(os.tmpdir(), "axiomlet-action-args-fail-"));
        const binDir = path.join(work, "bin");
        const logPath = path.join(work, "argv.log");
        await mkdir(binDir, { recursive: true });
        await writeFile(logPath, "", "utf8");
        await writeFakeBin(binDir, "axiomlet", logPath);

        const env: NodeJS.ProcessEnv = {
          PATH: `${binDir}:${process.env["PATH"] ?? ""}`,
          GITHUB_ACTION_PATH: manifestPath.startsWith("action/")
            ? path.join(repoRoot, "action")
            : repoRoot,
          GITHUB_OUTPUT: path.join(work, "github-output.txt"),
          AXIOMLET_INPUT_STAGED: "true",
          AXIOMLET_INPUT_BASE: "",
          AXIOMLET_INPUT_SEVERITY: "info",
          AXIOMLET_INPUT_BASELINE: "",
          AXIOMLET_INPUT_POLICY_REF: "",
          AXIOMLET_INPUT_CONFIG: "",
          AXIOMLET_INPUT_FORMAT: "human",
          AXIOMLET_INPUT_SARIF_FILE: "",
          AXIOMLET_INPUT_ARGS: '"unclosed',
          AXIOMLET_INPUT_FAIL_ON_FINDINGS: "false",
        };
        await writeFile(env["GITHUB_OUTPUT"] ?? "", "", "utf8");

        const checkResult = await runBash(check!, env, work);
        expect(checkResult.code).toBe(2);
        expect(checkResult.stderr).toMatch(/could not parse Action input args/i);
      });
    });
  }
});
