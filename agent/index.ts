import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { createHash, randomUUID } from "node:crypto";
import { existsSync, mkdirSync, rmSync } from "node:fs";
import { realpath, stat } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import {
  createAgentSession,
  createExtensionRuntime,
  ModelRuntime,
  SessionManager,
  SettingsManager,
  type ResourceLoader,
} from "@earendil-works/pi-coding-agent";
import { createWorkspaceTools } from "./tools";

const PORT = Number(process.env.AGENT_PORT || 8080);
const INTERNAL_TOKEN = process.env.AGENT_INTERNAL_TOKEN || "";
const WORKSPACES_DIR = process.env.WORKSPACES_DIR || "/data/workspaces";
const SESSIONS_DIR = process.env.AGENT_SESSIONS_DIR || "/data/sessions";
const AGENT_DIR = process.env.PI_CODING_AGENT_DIR || "/data/agent";
const MAX_CONCURRENCY = Number(process.env.AGENT_MAX_CONCURRENCY || 1);

type CachedRuntime = {
  runtime: Awaited<ReturnType<typeof ModelRuntime.create>>;
  lastUsed: number;
};
const runtimeCache = new Map<string, CachedRuntime>();
const RUNTIME_CACHE_MAX = 4;
const RUNTIME_CACHE_TTL_MS = 15 * 60_000;

const requestSchema = z.object({
  runId: z.string().min(1).max(100),
  threadId: z.string().uuid(),
  projectId: z.string().uuid(),
  workspacePath: z.string().min(1),
  sessionFile: z.string().optional().nullable(),
  model: z.string().min(1).max(100),
  thinkingLevel: z.enum(["off", "minimal", "low", "medium", "high", "xhigh"]).default("medium"),
  apiKey: z.string().min(10),
  systemPrompt: z.string().min(1).max(40_000),
  message: z.string().min(1).max(20_000),
  locale: z.enum(["en", "fa"]).default("en"),
  intent: z.string().min(1).max(40).optional(),
  depth: z.enum(["foundational", "intermediate", "advanced"]).optional(),
});

let active = 0;
const activeRuns = new Map<string, () => void>();

function log(event: string, data: Record<string, unknown> = {}) {
  console.log(JSON.stringify({ ts: new Date().toISOString(), service: "agent", event, ...data }));
}

function sendJson(res: ServerResponse, status: number, body: unknown) {
  res.writeHead(status, { "Content-Type": "application/json", "Cache-Control": "no-store" });
  res.end(JSON.stringify(body));
}

function sendEvent(res: ServerResponse, event: Record<string, unknown>) {
  res.write(`data: ${JSON.stringify(event)}\n\n`);
}

function statusText(locale: "en" | "fa", phase: string, detail?: string) {
  const en: Record<string, string> = {
    thinking: "Thinking about the request",
    searching: "Searching the repository",
    structure: "Inspecting the project structure",
    reviewing: "Reviewing issues and pull requests",
    analyzing: "Synthesizing a coherent explanation",
    writing: "Preparing the response",
    done: "Done",
  };
  const fa: Record<string, string> = {
    thinking: "در حال بررسی درخواست",
    searching: "در حال جست‌وجو در مخزن",
    structure: "در حال بررسی ساختار پروژه",
    reviewing: "در حال بررسی issueها و pull requestها",
    analyzing: "در حال ترکیب یافته‌ها در یک توضیح منسجم",
    writing: "در حال آماده‌سازی پاسخ",
    done: "پایان",
  };
  const label = (locale === "fa" ? fa[phase] : en[phase]) ?? phase;
  return detail ? `${label}: ${detail}` : label;
}

function toolStatus(locale: "en" | "fa", toolName: string, args: unknown): { phase: string; detail?: string } {
  const record = (args && typeof args === "object" ? args : {}) as Record<string, unknown>;
  const target = typeof record.path === "string" ? record.path.slice(0, 100) : undefined;
  const number = typeof record.number === "number" ? `#${record.number}` : undefined;
  if (toolName === "read_file") return { phase: "inspecting", detail: target };
  if (toolName === "search_code") return { phase: "searching" };
  if (toolName === "list_files") return { phase: "structure" };
  if (toolName === "get_issue" || toolName === "get_pull_request") return { phase: "reviewing", detail: number };
  if (toolName.startsWith("list_")) return { phase: "reviewing" };
  return { phase: "analyzing" };
}

async function getModelRuntime(apiKey: string, runId: string): Promise<{ runtime: CachedRuntime["runtime"]; cacheHit: boolean }> {
  const key = createHash("sha256").update(apiKey).digest("hex").slice(0, 24);
  const now = Date.now();
  for (const [cachedKey, cached] of runtimeCache) {
    if (now - cached.lastUsed > RUNTIME_CACHE_TTL_MS) runtimeCache.delete(cachedKey);
  }
  const hit = runtimeCache.get(key);
  if (hit) {
    hit.lastUsed = now;
    return { runtime: hit.runtime, cacheHit: true };
  }
  const tempAuth = `/tmp/gitipiti-agent-${runId}.json`;
  try {
    const runtime = await ModelRuntime.create({
      authPath: tempAuth,
      modelsPath: path.join(AGENT_DIR, "models.json"),
      allowModelNetwork: false,
      refreshOnCreate: false,
    });
    await runtime.setRuntimeApiKey("opencode-go", apiKey);
    runtimeCache.set(key, { runtime, lastUsed: now });
    while (runtimeCache.size > RUNTIME_CACHE_MAX) {
      const oldest = [...runtimeCache.entries()].sort((a, b) => a[1].lastUsed - b[1].lastUsed)[0];
      if (!oldest) break;
      runtimeCache.delete(oldest[0]);
    }
    return { runtime, cacheHit: false };
  } finally {
    try { rmSync(tempAuth, { force: true }); } catch { /* ignore */ }
  }
}

function inside(root: string, candidate: string): boolean {
  return candidate === root || candidate.startsWith(root + path.sep);
}

async function readBody(req: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    size += buffer.length;
    if (size > 1_500_000) throw new Error("Request body too large");
    chunks.push(buffer);
  }
  return JSON.parse(Buffer.concat(chunks).toString("utf8"));
}

function emptyResourceLoader(systemPrompt: string): ResourceLoader {
  return {
    getExtensions: () => ({ extensions: [], errors: [], runtime: createExtensionRuntime() }),
    getSkills: () => ({ skills: [], diagnostics: [] }),
    getPrompts: () => ({ prompts: [], diagnostics: [] }),
    getThemes: () => ({ themes: [], diagnostics: [] }),
    getAgentsFiles: () => ({ agentsFiles: [] }),
    getSystemPrompt: () => systemPrompt,
    getSystemPromptSource: () => undefined,
    getAppendSystemPrompt: () => [],
    getAppendSystemPromptSources: () => [],
    extendResources: () => {},
    reload: async () => {},
  };
}

async function handleChat(req: IncomingMessage, res: ServerResponse) {
  if (req.headers.authorization !== `Bearer ${INTERNAL_TOKEN}`) {
    sendJson(res, 401, { error: { code: "unauthorized" } });
    return;
  }
  if (active >= MAX_CONCURRENCY) {
    sendJson(res, 429, { error: { code: "busy", message: "The agent is busy. Try again shortly." } });
    return;
  }

  let body: z.infer<typeof requestSchema>;
  try {
    body = requestSchema.parse(await readBody(req));
  } catch (error) {
    sendJson(res, 400, { error: { code: "bad_request", message: error instanceof Error ? error.message : "Invalid request" } });
    return;
  }

  let workspace: string;
  let workspaceInfo;
  try {
    workspace = await realpath(body.workspacePath);
    workspaceInfo = await stat(workspace);
    const root = await realpath(WORKSPACES_DIR);
    if (!inside(root, workspace) || !workspaceInfo.isDirectory()) throw new Error("Invalid workspace");
  } catch {
    sendJson(res, 400, { error: { code: "workspace_unavailable", message: "The project workspace is not available." } });
    return;
  }

  mkdirSync(SESSIONS_DIR, { recursive: true });
  mkdirSync(AGENT_DIR, { recursive: true });
  const sessionDir = path.join(SESSIONS_DIR, body.projectId);
  mkdirSync(sessionDir, { recursive: true });

  let sessionFile: string | undefined;
  if (body.sessionFile) {
    try {
      const requested = await realpath(body.sessionFile);
      const root = await realpath(SESSIONS_DIR);
      if (inside(root, requested) && existsSync(requested)) sessionFile = requested;
    } catch {
      sessionFile = undefined;
    }
  }

  active += 1;
  const started = Date.now();
  let session: Awaited<ReturnType<typeof createAgentSession>>["session"] | undefined;
  let finished = false;
  let aborted = false;
  log("run.start", { runId: body.runId, projectId: body.projectId, threadId: body.threadId, model: body.model, intent: body.intent, depth: body.depth });
  const watchdog = setTimeout(() => {
    log("run.watchdog", { runId: body.runId, projectId: body.projectId, threadId: body.threadId });
    process.exit(1);
  }, Number(process.env.AGENT_RUN_TIMEOUT_MS || 300_000) + 60_000);

  res.writeHead(200, {
    "Content-Type": "text/event-stream; charset=utf-8",
    "Cache-Control": "no-store",
    Connection: "keep-alive",
    "X-Accel-Buffering": "no",
  });
  res.flushHeaders?.();
  sendEvent(res, { type: "start", runId: body.runId });
  sendEvent(res, {
    type: "preamble",
    text: body.locale === "fa"
      ? "مخزن را بررسی می‌کنم و شواهد لازم برای پاسخ را جمع‌آوری می‌کنم."
      : "I'll inspect the repository and gather the evidence needed to answer.",
  });
  sendEvent(res, { type: "status", phase: "thinking", message: statusText(body.locale, "thinking") });

  const cleanup = () => {
    activeRuns.delete(body.runId);
    clearTimeout(watchdog);
    try { session?.dispose(); } catch { /* ignore */ }
    if (!finished) active = Math.max(0, active - 1);
  };

  try {
    const { runtime: modelRuntime, cacheHit } = await getModelRuntime(body.apiKey, body.runId);
    log("runtime.ready", { runId: body.runId, cacheHit });
    const model = modelRuntime.getModel("opencode-go", body.model);
    if (!model) throw new Error(`Model not found: ${body.model}`);

    const sessionManager = sessionFile
      ? SessionManager.open(sessionFile, SESSIONS_DIR, workspace)
      : SessionManager.create(workspace, sessionDir);

    const settingsManager = SettingsManager.inMemory({
      compaction: { enabled: true },
      retry: { enabled: true, maxRetries: 2 },
    });

    const created = await createAgentSession({
      cwd: workspace,
      agentDir: AGENT_DIR,
      modelRuntime,
      model,
      thinkingLevel: body.thinkingLevel,
      tools: ["read_file", "search_code", "list_files", "list_issues", "get_issue", "list_pull_requests", "get_pull_request"],
      customTools: createWorkspaceTools(workspace, {
        projectId: body.projectId,
        dataUrl: process.env.DATA_API_URL || "http://web:3000",
        token: INTERNAL_TOKEN,
      }),
      resourceLoader: emptyResourceLoader(body.systemPrompt),
      sessionManager,
      settingsManager,
    });
    session = created.session;

    let wroteStatus = false;
    let analyzeTimer: NodeJS.Timeout | undefined;
    const clearAnalyzeTimer = () => {
      if (analyzeTimer) {
        clearTimeout(analyzeTimer);
        analyzeTimer = undefined;
      }
    };
    const unsubscribe = session.subscribe((event) => {
      if (event.type === "message_update" && event.assistantMessageEvent.type === "text_delta") {
        clearAnalyzeTimer();
        if (!wroteStatus) {
          wroteStatus = true;
          sendEvent(res, { type: "status", phase: "writing", message: statusText(body.locale, "writing") });
        }
        sendEvent(res, { type: "token", delta: event.assistantMessageEvent.delta });
      } else if (event.type === "tool_execution_start") {
        clearAnalyzeTimer();
        const status = toolStatus(body.locale, event.toolName, event.args);
        sendEvent(res, { type: "tool", name: event.toolName });
        sendEvent(res, { type: "status", phase: status.phase, message: statusText(body.locale, status.phase, status.detail) });
      } else if (event.type === "tool_execution_end") {
        sendEvent(res, { type: "tool_end", name: event.toolName, isError: event.isError });
        clearAnalyzeTimer();
        analyzeTimer = setTimeout(() => {
          sendEvent(res, { type: "status", phase: "analyzing", message: statusText(body.locale, "analyzing") });
        }, 700);
      }
    });

    const abort = () => {
      if (!finished) {
        aborted = true;
        log("run.abort", { runId: body.runId, projectId: body.projectId, threadId: body.threadId });
        session?.abort().catch(() => {});
      }
    };
    activeRuns.set(body.runId, abort);
    req.on("close", abort);
    const timeout = setTimeout(abort, Number(process.env.AGENT_RUN_TIMEOUT_MS || 300_000));

    try {
      await session.prompt(body.message);
      const text = session.getLastAssistantText()?.trim();
      if (!text) throw new Error(aborted ? "The investigation timed out." : "The agent returned an empty answer");
      sendEvent(res, {
        type: "done",
        runId: body.runId,
        text,
        sessionFile: session.sessionFile ?? null,
        model: body.model,
        durationMs: Date.now() - started,
      });
    } finally {
      clearTimeout(timeout);
      clearAnalyzeTimer();
      req.off("close", abort);
      unsubscribe();
    }
    finished = true;
    active = Math.max(0, active - 1);
    res.end();
    log("run.done", { runId: body.runId, projectId: body.projectId, threadId: body.threadId, durationMs: Date.now() - started });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Agent run failed";
    log("run.error", { runId: body.runId, projectId: body.projectId, error: message.slice(0, 500) });
    if (!res.headersSent) sendJson(res, 500, { error: { code: "agent_failed", message: "Agent run failed" } });
    else {
      sendEvent(res, { type: "error", message: message.slice(0, 1000) });
      res.end();
    }
    finished = true;
    active = Math.max(0, active - 1);
  } finally {
    cleanup();
  }
}

const server = createServer((req, res) => {
  if (req.method === "GET" && req.url === "/health") {
    sendJson(res, 200, { ok: true, service: "agent", active, concurrency: MAX_CONCURRENCY });
    return;
  }
  if (req.method === "POST" && req.url === "/v1/chat") {
    handleChat(req, res).catch((error) => {
      log("request.fatal", { error: error instanceof Error ? error.message : String(error) });
      if (!res.headersSent) sendJson(res, 500, { error: { code: "internal_error" } });
      else res.end();
    });
    return;
  }
  if (req.method === "POST" && req.url === "/v1/abort") {
    if (req.headers.authorization !== `Bearer ${INTERNAL_TOKEN}`) {
      sendJson(res, 401, { error: { code: "unauthorized" } });
      return;
    }
    void readBody(req).then((raw) => {
      const parsed = z.object({ runId: z.string().min(1) }).safeParse(raw);
      if (!parsed.success) {
        sendJson(res, 400, { error: { code: "bad_request" } });
        return;
      }
      const abort = activeRuns.get(parsed.data.runId);
      if (!abort) {
        sendJson(res, 404, { error: { code: "run_not_found" } });
        return;
      }
      abort();
      sendJson(res, 200, { ok: true });
    }).catch(() => sendJson(res, 400, { error: { code: "bad_request" } }));
    return;
  }
  sendJson(res, 404, { error: { code: "not_found" } });
});

server.listen(PORT, "0.0.0.0", () => {
  log("agent.ready", { port: PORT, concurrency: MAX_CONCURRENCY });
});

process.on("SIGTERM", () => {
  server.close(() => process.exit(0));
});
