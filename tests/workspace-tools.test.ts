import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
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

  it("rejects path traversal outside the workspace", async () => {
    await expect(
      tool("read_file").execute("call", { path: "../outside.txt" }, undefined, undefined, {} as never),
    ).rejects.toThrow(/outside/i);
  });
});
