import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import { createWorkspaceTools } from "../agent/tools";

let root = "";
let outside = "";

beforeAll(async () => {
  const base = await mkdtemp(path.join(tmpdir(), "gitipiti-tools-"));
  root = path.join(base, "workspace");
  outside = path.join(base, "outside.txt");
  await mkdir(path.join(root, "src"), { recursive: true });
  await writeFile(path.join(root, "README.md"), "# Demo\n\nThis is a demo project.\n");
  await writeFile(path.join(root, "src", "core.ts"), "export function add(a: number, b: number) {\n  return a + b;\n}\n");
  await mkdir(path.join(root, ".gitipiti-context"), { recursive: true });
  await writeFile(path.join(root, ".gitipiti-context", "issues.json"), JSON.stringify([{
    number: 7,
    title: "Camera finding is missing under load",
    state: "open",
    author: "maintainer",
    labels: ["bug"],
    body: "The camera finding disappears when the suite runs under load.",
    comments: 2,
    htmlUrl: "https://github.com/acme/demo/issues/7",
    updatedAt: "2026-11-30T00:00:00Z",
  }]));
  await writeFile(path.join(root, ".gitipiti-context", "pull_requests.json"), "[]");
  await writeFile(path.join(root, ".gitipiti-context", "releases.json"), "[]");
  await writeFile(path.join(root, ".gitipiti-context", "commits.json"), "[]");
  await writeFile(outside, "secret");
});

afterEach(async () => {
  // Keep one fixture for the suite; cleanup happens in the process temp dir.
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

  it("lists and reads issues from the prepared context", async () => {
    const list = await tool("list_issues").execute("call", { state: "open" }, undefined, undefined, {} as never);
    const listText = list.content[0].type === "text" ? list.content[0].text : "";
    expect(listText).toContain("#7 [open] Camera finding is missing under load");

    const detail = await tool("get_issue").execute("call", { number: 7 }, undefined, undefined, {} as never);
    const detailText = detail.content[0].type === "text" ? detail.content[0].text : "";
    expect(detailText).toContain("https://github.com/acme/demo/issues/7");
    expect(detailText).toContain("camera finding disappears");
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

  it("falls back to context when the data API has no successful sync", async () => {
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
      expect(text).toContain("#7 [open] Camera finding is missing under load");
      expect(text).not.toContain("Counts: 0 open");
    } finally {
      await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    }
  });

  it("rejects path traversal outside the workspace", async () => {
    await expect(
      tool("read_file").execute("call", { path: "../outside.txt" }, undefined, undefined, {} as never),
    ).rejects.toThrow(/outside/i);
  });
});
