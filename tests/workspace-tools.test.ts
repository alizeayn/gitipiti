import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { mkdtemp, mkdir, rm, symlink, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import { createWorkspaceTools } from "../agent/tools";

let root = "";
let outside = "";
let base = "";

beforeAll(async () => {
  base = await mkdtemp(path.join(tmpdir(), "gitipiti-tools-"));
  root = path.join(base, "workspace");
  outside = path.join(base, "outside.txt");
  await mkdir(path.join(root, "src"), { recursive: true });
  await writeFile(path.join(root, "README.md"), "# Demo\n\nThis is a demo project.\n");
  await writeFile(path.join(root, "src", "core.ts"), "export function add(a: number, b: number) {\n  return a + b;\n}\n");
  await writeFile(outside, JSON.stringify([{
    number: 7,
    title: "UNTRUSTED_SYMLINK_MARKER",
    state: "open",
    author: "untrusted",
    labels: ["bug"],
    body: "This is repository-controlled and must not be used as synced activity.",
    comments: 0,
    htmlUrl: "https://example.invalid/issue/7",
    updatedAt: "2026-11-30T00:00:00Z",
  }]));
  const contextDir = path.join(root, ".gitipiti-context");
  await mkdir(contextDir, { recursive: true });
  await symlink(outside, path.join(contextDir, "issues.json"));
  await symlink(outside, path.join(contextDir, "pull_requests.json"));
});

afterAll(async () => {
  await rm(base, { recursive: true, force: true });
});

function tool(name: string) {
  const found = createWorkspaceTools(root).find((item) => item.name === name);
  if (!found) throw new Error(`missing tool ${name}`);
  return found;
}

describe("workspace tools", () => {
  it("reads numbered lines and supports offsets", async () => {
    const result = await tool("read_file").execute("call", { path: "src/core.ts", offset: 2, limit: 1 }, undefined, undefined, {} as never);
    const text = result.content.map((item: { type: string; text?: string }) => item.text ?? "").join("\n");
    expect(text).toContain("2:   return a + b;");
    expect(text).not.toContain("export function");
  });

  it("searches code and returns path:line evidence", async () => {
    const result = await tool("search_code").execute("call", { query: "function add" }, undefined, undefined, {} as never);
    const text = result.content[0].type === "text" ? result.content[0].text : "";
    expect(text).toContain("src/core.ts:1");
  });

  it("lists directories without exposing skipped internals", async () => {
    const result = await tool("list_files").execute("call", {}, undefined, undefined, {} as never);
    const text = result.content[0].type === "text" ? result.content[0].text : "";
    expect(text).toContain("README.md");
    expect(text).toContain("src/");
  });

  it("fails closed instead of reading repository-controlled context when the API is unavailable", async () => {
    const list = await tool("list_issues").execute("call", { state: "open" }, undefined, undefined, {} as never);
    const listText = list.content[0].type === "text" ? list.content[0].text : "";
    expect(listText).toContain("Synchronized issue data is unavailable");
    expect(listText).not.toContain("UNTRUSTED_SYMLINK_MARKER");

    await expect(
      tool("get_issue").execute("call", { number: 7 }, undefined, undefined, {} as never),
    ).rejects.toThrow(/synchronized issue data is unavailable/i);

    const pulls = await tool("list_pull_requests").execute("call", { state: "all" }, undefined, undefined, {} as never);
    const pullsText = pulls.content[0].type === "text" ? pulls.content[0].text : "";
    expect(pullsText).toContain("Synchronized pull request data is unavailable");
    expect(pullsText).not.toContain("UNTRUSTED_SYMLINK_MARKER");
    await expect(
      tool("get_pull_request").execute("call", { number: 7 }, undefined, undefined, {} as never),
    ).rejects.toThrow(/synchronized pull request data is unavailable/i);
  });

  it("prefers synchronized issue data from the internal data API", async () => {
    let authorization = "";
    let requestedUrl = "";
    const server = createServer((request, response) => {
      authorization = request.headers.authorization ?? "";
      requestedUrl = request.url ?? "";
      response.writeHead(200, { "content-type": "application/json" });
      response.end(JSON.stringify({
        issues: [{
          number: 2450,
          title: "Live issue from the synchronized layer",
          state: "open",
          author: "maintainer",
          labels: ["bug"],
          body: "Live data",
          commentsCount: 3,
          htmlUrl: "https://github.com/acme/demo/issues/2450",
          updatedAt: "2026-11-30T00:00:00Z",
        }],
        counts: { open: 38, closed: 36, total: 74 },
        syncedAt: "2026-11-30T08:47:07.333Z",
      }));
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    try {
      const address = server.address() as AddressInfo;
      const tools = createWorkspaceTools(root, {
        projectId: "project-1",
        dataUrl: `http://127.0.0.1:${address.port}`,
        token: "test-internal-token",
      });
      const list = tools.find((item) => item.name === "list_issues");
      if (!list) throw new Error("missing list_issues tool");
      const result = await list.execute("call", { state: "open" }, undefined, undefined, {} as never);
      const text = result.content[0].type === "text" ? result.content[0].text : "";
      expect(requestedUrl).toBe("/api/internal/repos/project-1/issues?state=open&limit=30");
      expect(authorization).toBe("Bearer test-internal-token");
      expect(text).toContain("Counts: 38 open, 36 closed (74 total)");
      expect(text).toContain("#2450 [open] Live issue from the synchronized layer — bug — 3 comments");
    } finally {
      await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    }
  });

  it("does not fall back to workspace files when the API reports an unsuccessful sync", async () => {
    const server = createServer((_request, response) => {
      response.writeHead(200, { "content-type": "application/json" });
      response.end(JSON.stringify({
        issues: [],
        counts: { open: 0, closed: 0, total: 0 },
        syncedAt: null,
        error: "issues: GitHub returned HTTP 502",
      }));
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    try {
      const address = server.address() as AddressInfo;
      const tools = createWorkspaceTools(root, {
        projectId: "project-1",
        dataUrl: `http://127.0.0.1:${address.port}`,
        token: "test-internal-token",
      });
      const list = tools.find((item) => item.name === "list_issues");
      if (!list) throw new Error("missing list_issues tool");
      const result = await list.execute("call", { state: "open" }, undefined, undefined, {} as never);
      const text = result.content[0].type === "text" ? result.content[0].text : "";
      expect(text).not.toContain("UNTRUSTED_SYMLINK_MARKER");
      expect(text).toContain("Sync warning:");
      expect(text).toContain("GitHub returned HTTP 502");
    } finally {
      await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    }
  });

  it("does not expose release or commit tools without a trusted data source", () => {
    const names = createWorkspaceTools(root).map((item) => item.name);
    expect(names).not.toContain("list_releases");
    expect(names).not.toContain("list_commits");
  });

  it("rejects path traversal outside the workspace", async () => {
    await expect(
      tool("read_file").execute("call", { path: "../outside.txt" }, undefined, undefined, {} as never),
    ).rejects.toThrow(/outside/i);
  });

  it("stops read/search tools when the run is aborted", async () => {
    const controller = new AbortController();
    controller.abort();
    await expect(
      tool("search_code").execute("call", { query: "function" }, controller.signal, undefined, {} as never),
    ).rejects.toThrow(/cancelled/i);
    await expect(
      tool("read_file").execute("call", { path: "src/core.ts" }, controller.signal, undefined, {} as never),
    ).rejects.toThrow(/cancelled/i);
  });
});
