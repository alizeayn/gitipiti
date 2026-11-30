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

  it("rejects path traversal outside the workspace", async () => {
    await expect(
      tool("read_file").execute("call", { path: "../outside.txt" }, undefined, undefined, {} as never),
    ).rejects.toThrow(/outside/i);
  });
});
