import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { csharpAnalyzer } from "../../src/analyzers/index.js";
import {
  csharpNamespaceDirectoryCandidates,
  csharpUsingCandidates,
} from "../../src/analyzers/csharp/index.js";

async function writeCs(root: string, relativePath: string, contents: string): Promise<void> {
  const absolute = path.join(root, relativePath);
  await mkdir(path.dirname(absolute), { recursive: true });
  await writeFile(absolute, contents, "utf8");
}

describe("C# namespace-only usings", () => {
  it("has no type-file candidates for a single-segment using", () => {
    expect(csharpUsingCandidates("Infra")).toEqual([]);
    expect(csharpNamespaceDirectoryCandidates("Infra")).toEqual([
      "Infra",
      "src/Infra",
      "src/main/csharp/Infra",
    ]);
  });

  it("resolves using Infra; to a project source file under the namespace directory", async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), "axiomlet-csharp-"));
    await writeCs(
      root,
      "src/Domain/User.cs",
      ["using Infra;", "namespace Domain;", "public class User {}", ""].join("\n"),
    );
    await writeCs(
      root,
      "src/Infra/Db.cs",
      ["namespace Infra;", "public class Db {}", ""].join("\n"),
    );

    const result = await csharpAnalyzer.analyze({
      repositoryRoot: root,
      filePaths: ["src/Domain/User.cs"],
    });

    const usingInfra = result.files[0]?.imports.find((entry) => entry.specifier === "Infra");
    expect(usingInfra?.resolvedPath).toBe("src/Infra/Db.cs");
  });

  it("leaves BCL namespace usings unresolved when no project source matches", async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), "axiomlet-csharp-"));
    await writeCs(
      root,
      "src/Domain/User.cs",
      ["using System;", "namespace Domain;", "public class User {}", ""].join("\n"),
    );

    const result = await csharpAnalyzer.analyze({
      repositoryRoot: root,
      filePaths: ["src/Domain/User.cs"],
    });

    const system = result.files[0]?.imports.find((entry) => entry.specifier === "System");
    expect(system?.resolvedPath).toBeUndefined();
  });
});
