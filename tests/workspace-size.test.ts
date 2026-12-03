import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { access, mkdtemp, mkdir, rm, symlink, utimes, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { directorySize, pruneStaleWorkspaceSnapshots } from "../lib/workspace";

let base = "";
let root = "";

beforeAll(async () => {
  base = await mkdtemp(path.join(tmpdir(), "gitipiti-size-"));
  root = path.join(base, "workspace");
  const outside = path.join(base, "outside");
  await mkdir(path.join(root, "src"), { recursive: true });
  await mkdir(outside, { recursive: true });
  await writeFile(path.join(root, "src", "small.ts"), "x".repeat(512));
  await writeFile(path.join(outside, "large.bin"), Buffer.alloc(1024 * 1024));
  await symlink(path.join(outside, "large.bin"), path.join(root, "linked-file"));
  await symlink(path.join(root, "missing-target"), path.join(root, "dangling-link"));
});

afterAll(async () => {
  await rm(base, { recursive: true, force: true });
});

describe("workspace size accounting", () => {
  it("counts symlink entries without following external or dangling targets", async () => {
    const size = await directorySize(root);
    expect(size).toBeGreaterThanOrEqual(512);
    expect(size).toBeLessThan(100_000);
  });

  it("prunes only aged, unreferenced source snapshots for a failed workspace", async () => {
    const stale = path.join(root, "source-old");
    const current = path.join(root, "source-current");
    const mirror = path.join(root, "mirror.git");
    await mkdir(stale);
    await mkdir(current);
    await mkdir(mirror);
    const old = new Date(Date.now() - 8 * 60 * 60 * 1000);
    await utimes(stale, old, old);

    const removed = await pruneStaleWorkspaceSnapshots(root, null, "failed");
    expect(removed).toBe(1);
    await expect(access(stale)).rejects.toThrow();
    await expect(access(current)).resolves.toBeUndefined();
    await expect(access(mirror)).resolves.toBeUndefined();
  });
});
