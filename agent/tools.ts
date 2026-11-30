import { lstat, readFile, readdir, realpath, stat } from "node:fs/promises";
import path from "node:path";
import { Type } from "typebox";
import { defineTool } from "@earendil-works/pi-coding-agent";

const SKIP_DIRS = new Set([".git", "node_modules", "dist", "build", ".next", "coverage", "vendor", ".venv", "venv", "__pycache__"]);
const MAX_READ_BYTES = 48_000;
const MAX_READ_LINES = 500;
const MAX_MATCHES = 120;
const MAX_FILES_SCANNED = 6_000;
const MAX_LIST_ENTRIES = 300;

function inside(root: string, candidate: string): boolean {
  return candidate === root || candidate.startsWith(root + path.sep);
}

async function safePath(root: string, requested: string): Promise<string> {
  const resolved = path.resolve(root, requested || ".");
  const real = await realpath(resolved);
  if (!inside(root, real)) throw new Error("Path is outside the project workspace");
  return real;
}

function looksBinary(buffer: Buffer): boolean {
  return buffer.subarray(0, 4096).includes(0);
}

function formatLine(line: string, number: number): string {
  return `${String(number).padStart(5, " ")}: ${line}`;
}

async function walk(root: string, callback: (file: string, relative: string) => Promise<boolean>) {
  let scanned = 0;
  async function visit(dir: string): Promise<boolean> {
    const entries = await readdir(dir, { withFileTypes: true });
    for (const entry of entries) {
      if (scanned >= MAX_FILES_SCANNED) return false;
      if (entry.isSymbolicLink()) continue;
      const full = path.join(dir, entry.name);
      const relative = path.relative(root, full);
      if (entry.isDirectory()) {
        if (SKIP_DIRS.has(entry.name)) continue;
        if (!(await visit(full))) return false;
      } else if (entry.isFile()) {
        scanned += 1;
        if (!(await callback(full, relative))) return false;
      }
    }
    return true;
  }
  return visit(root);
}

export function createWorkspaceTools(workspacePath: string) {
  let root = workspacePath;

  const init = (async () => {
    const real = await realpath(workspacePath);
    const info = await stat(real);
    if (!info.isDirectory()) throw new Error("Workspace is not a directory");
    root = real;
  })();

  const readFileTool = defineTool({
    name: "read_file",
    label: "Read file",
    description: "Read a text file from the project workspace. Returns numbered lines so you can cite path:line. Paths are relative to the workspace root. Output is capped.",
    parameters: Type.Object({
      path: Type.String({ description: "Relative file path" }),
      offset: Type.Optional(Type.Number({ description: "1-indexed start line" })),
      limit: Type.Optional(Type.Number({ description: "Maximum lines, capped at 500" })),
    }),
    execute: async (_id, params, _signal) => {
      await init;
      const absolute = await safePath(root, params.path);
      const info = await stat(absolute);
      if (!info.isFile()) throw new Error("Not a regular file");
      if (info.size > 2_000_000) throw new Error("File is too large to read directly");
      const buffer = await readFile(absolute);
      if (looksBinary(buffer)) throw new Error("Binary files are not supported");
      const lines = buffer.toString("utf8").split("\n");
      const start = Math.max(0, (params.offset ?? 1) - 1);
      const limit = Math.min(params.limit ?? MAX_READ_LINES, MAX_READ_LINES);
      const selected = lines.slice(start, start + limit);
      let text = selected.map((line, index) => formatLine(line, start + index + 1)).join("\n");
      if (Buffer.byteLength(text, "utf8") > MAX_READ_BYTES) {
        text = text.slice(0, MAX_READ_BYTES) + "\n[truncated by byte limit]";
      }
      if (start + selected.length < lines.length) {
        text += `\n\n[${lines.length - (start + selected.length)} more lines. Use offset=${start + selected.length + 1} to continue.]`;
      }
      return {
        content: [{ type: "text", text: `File: ${params.path}\n\n${text}` }],
        details: {},
      };
    },
  });

  const searchTool = defineTool({
    name: "search_code",
    label: "Search code",
    description: "Search source files in the project workspace with a regular expression. Returns matching path:line snippets so you can cite them.",
    parameters: Type.Object({
      query: Type.String({ description: "Regular expression or literal text" }),
      caseSensitive: Type.Optional(Type.Boolean({ description: "Default false" })),
    }),
    execute: async (_id, params, _signal) => {
      await init;
      let regex: RegExp;
      try {
        regex = new RegExp(params.query, params.caseSensitive ? "g" : "gi");
      } catch {
        regex = new RegExp(params.query.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), params.caseSensitive ? "g" : "gi");
      }
      const matches: string[] = [];
      await walk(root, async (absolute, relative) => {
        if (matches.length >= MAX_MATCHES) return false;
        const info = await stat(absolute);
        if (info.size > 1_500_000) return true;
        const buffer = await readFile(absolute);
        if (looksBinary(buffer)) return true;
        const lines = buffer.toString("utf8").split("\n");
        for (let index = 0; index < lines.length; index += 1) {
          regex.lastIndex = 0;
          if (regex.test(lines[index])) {
            matches.push(`${relative}:${index + 1}: ${lines[index].trim().slice(0, 240)}`);
            if (matches.length >= MAX_MATCHES) break;
          }
        }
        return matches.length < MAX_MATCHES;
      });
      return {
        content: [{
          type: "text",
          text: matches.length
            ? `Matches (${matches.length}):\n${matches.join("\n")}`
            : "No matches found in the project workspace.",
        }],
        details: {},
      };
    },
  });

  const listTool = defineTool({
    name: "list_files",
    label: "List files",
    description: "List files and directories in the project workspace. Use this to navigate the repository structure.",
    parameters: Type.Object({
      path: Type.Optional(Type.String({ description: "Relative directory path, default workspace root" })),
    }),
    execute: async (_id, params, _signal) => {
      await init;
      const absolute = await safePath(root, params.path ?? ".");
      const info = await lstat(absolute);
      if (!info.isDirectory()) throw new Error("Not a directory");
      const entries = await readdir(absolute, { withFileTypes: true });
      const visible = entries
        .filter((entry) => !SKIP_DIRS.has(entry.name))
        .slice(0, MAX_LIST_ENTRIES)
        .map((entry) => `${entry.isDirectory() ? "dir " : "file"} ${entry.name}${entry.isDirectory() ? "/" : ""}`);
      return {
        content: [{ type: "text", text: visible.length ? visible.join("\n") : "(empty directory)" }],
        details: {},
      };
    },
  });

  return [readFileTool, searchTool, listTool];
}
