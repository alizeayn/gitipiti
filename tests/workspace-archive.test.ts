import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { access, mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import path from "node:path";
import { archiveAndExtract } from "../lib/workspace";

let base = "";
let repository = "";
let output = "";
let revision = "";

beforeAll(async () => {
  base = await mkdtemp(path.join(tmpdir(), "gitipiti-archive-"));
  repository = path.join(base, "repo");
  output = path.join(base, "output");
  await mkdir(path.join(repository, "src"), { recursive: true });
  await mkdir(path.join(repository, ".repos", "nested-project"), { recursive: true });
  await mkdir(path.join(repository, "apps", "desktop", ".repos", "nested-project"), { recursive: true });
  await mkdir(output, { recursive: true });
  await writeFile(path.join(repository, "src", "index.ts"), "export const answer = 42;\n");
  await writeFile(path.join(repository, ".repos", "nested-project", "readme.md"), "nested checkout\n");
  await writeFile(path.join(repository, "apps", "desktop", ".repos", "nested-project", "readme.md"), "nested checkout\n");
  execFileSync("git", ["init", "-q"], { cwd: repository });
  execFileSync("git", ["config", "user.name", "Gitipiti test"], { cwd: repository });
  execFileSync("git", ["config", "user.email", "gitipiti-test@example.invalid"], { cwd: repository });
  execFileSync("git", ["add", "."], { cwd: repository });
  execFileSync("git", ["commit", "-qm", "fixture"], { cwd: repository });
  revision = execFileSync("git", ["rev-parse", "HEAD"], { cwd: repository, encoding: "utf8" }).trim();
});

afterAll(async () => {
  await rm(base, { recursive: true, force: true });
});

describe("agent workspace archive", () => {
  it("excludes nested repository caches but retains the repository source", async () => {
    await archiveAndExtract(repository, revision, output);
    await expect(access(path.join(output, "src", "index.ts"))).resolves.toBeUndefined();
    await expect(access(path.join(output, ".repos"))).rejects.toThrow();
    await expect(access(path.join(output, "apps", "desktop", ".repos"))).rejects.toThrow();
  });
});
