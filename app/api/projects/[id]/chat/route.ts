import { randomUUID } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { requireApiAuth } from "@/lib/auth";
import { getProject } from "@/lib/projects";
import { getActiveApiKey, getModelForPurpose } from "@/lib/settings";
import {
  buildSystemPrompt,
  getChatMessages,
  getOrCreateThread,
  saveMessage,
  updateThreadSession,
  updateThreadWorkspaceRevision,
} from "@/lib/chat";
import { enqueueWorkspace, getWorkspace } from "@/lib/workspace";
import { detectChatIntent } from "@/lib/chat-intent";

export const runtime = "nodejs";
export const maxDuration = 300;

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const unauthorized = await requireApiAuth(request);
  if (unauthorized) return unauthorized;
  const { id } = await context.params;
  const project = await getProject(id);
  if (!project) return NextResponse.json({ error: { code: "not_found" } }, { status: 404 });
  const thread = await getOrCreateThread(project.id);
  const [messages, workspace] = await Promise.all([
    getChatMessages(thread.id),
    getWorkspace(project.id),
  ]);
  return NextResponse.json({
    threadId: thread.id,
    messages,
    workspace: {
      status: workspace?.status === "ready" && (workspace.context_version ?? 0) < 4
        ? "missing"
        : workspace?.status ?? "missing",
      path: workspace?.path ?? null,
      error: workspace?.error ?? null,
      excludedPaths: workspace?.excluded_paths ?? [],
    },
  });
}

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const unauthorized = await requireApiAuth(request);
  if (unauthorized) return unauthorized;
  const { id } = await context.params;
  const project = await getProject(id);
  if (!project) return NextResponse.json({ error: { code: "not_found" } }, { status: 404 });

  const body = (await request.json().catch(() => ({}))) as { message?: string; locale?: string };
  const message = body.message?.trim();
  if (!message || message.length > 20_000) {
    return NextResponse.json({ error: { code: "invalid_message" } }, { status: 400 });
  }
  const locale = body.locale === "fa" ? "fa" : "en";
  const intentResult = detectChatIntent(message);

  const workspace = await getWorkspace(project.id);
  if (workspace?.status === "failed") {
    return NextResponse.json(
      { error: { code: "workspace_failed", message: workspace.error ?? "Workspace preparation failed" } },
      { status: 409 },
    );
  }
  if (workspace?.status !== "ready" || !workspace.path || (workspace.context_version ?? 0) < 4) {
    await enqueueWorkspace(project.id, project.pushedAt);
    return NextResponse.json(
      { status: "preparing", workspaceStatus: workspace?.status ?? "missing" },
      { status: 202 },
    );
  }

  const thread = await getOrCreateThread(project.id);
  const userMessage = await saveMessage({ threadId: thread.id, role: "user", content: message, language: locale });

  const agentUrl = process.env.AGENT_INTERNAL_URL || "http://agent:8080";
  const agentToken = process.env.AGENT_INTERNAL_TOKEN;
  if (!agentToken) {
    return NextResponse.json({ error: { code: "agent_not_configured" } }, { status: 503 });
  }

  let apiKey: string;
  try {
    apiKey = await getActiveApiKey();
  } catch {
    return NextResponse.json({ error: { code: "llm_not_configured" } }, { status: 503 });
  }
  const model = await getModelForPurpose("agent");
  const runId = randomUUID();

  let upstream: Response;
  try {
    upstream = await fetch(`${agentUrl.replace(/\/$/, "")}/v1/chat`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${agentToken}`,
      },
      body: JSON.stringify({
        runId,
        threadId: thread.id,
        projectId: project.id,
        workspacePath: workspace.path,
        sessionFile: thread.workspace_revision === workspace.revision ? thread.pi_session_file : null,
        model,
        thinkingLevel: process.env.LLM_AGENT_THINKING_LEVEL || "medium",
        apiKey,
        systemPrompt: buildSystemPrompt(project, locale, workspace.excluded_paths ?? [], intentResult),
        intent: intentResult.intent,
        depth: intentResult.depth,
        message: `${locale === "fa"
          ? "پاسخ را به فارسی بده؛ کد، مسیرها و نام‌های فنی را انگلیسی نگه دار."
          : "Answer in English; keep code, paths, and technical identifiers in English."}\n\n${message}`,
        locale,
      }),
    });
  } catch {
    return NextResponse.json(
      { error: { code: "agent_unavailable", message: "The code agent is not available." } },
      { status: 503 },
    );
  }

  if (!upstream.ok) {
    const status = upstream.status === 429 ? 429 : 503;
    return NextResponse.json(
      { error: { code: status === 429 ? "agent_busy" : "agent_unavailable" } },
      { status },
    );
  }
  if (!upstream.body) {
    return NextResponse.json({ error: { code: "agent_unavailable" } }, { status: 503 });
  }

  const [clientStream, persistStream] = upstream.body.tee();
  void persistAgentStream(persistStream, {
    threadId: thread.id,
    model,
    locale,
    userMessageId: userMessage.id,
    workspaceRevision: workspace.revision,
  });

  return new Response(clientStream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-store",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}

async function persistAgentStream(
  stream: ReadableStream<Uint8Array>,
  options: { threadId: string; model: string; locale: "en" | "fa"; userMessageId: string; workspaceRevision: string | null },
) {
  const reader = stream.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let streamed = "";
  let saved = false;

  const handle = async (event: { type?: string; text?: string; delta?: string; sessionFile?: string | null }) => {
    if (event.type === "token" && typeof event.delta === "string") streamed += event.delta;
    if (event.type === "done" && !saved) {
      const finalText = (event.text ?? streamed).trim();
      if (finalText) {
        await saveMessage({
          threadId: options.threadId,
          role: "assistant",
          content: finalText,
          language: options.locale,
          model: options.model,
        });
      }
      await updateThreadSession(options.threadId, event.sessionFile ?? null);
      await updateThreadWorkspaceRevision(options.threadId, options.workspaceRevision);
      saved = true;
    }
  };

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const frames = buffer.split("\n\n");
      buffer = frames.pop() ?? "";
      for (const frame of frames) {
        const line = frame.split("\n").find((part) => part.startsWith("data: "));
        if (!line) continue;
        try { await handle(JSON.parse(line.slice(6))); } catch { /* ignore malformed frames */ }
      }
    }
    if (buffer.includes("data: ")) {
      try { await handle(JSON.parse(buffer.slice(buffer.indexOf("data: ") + 6))); } catch { /* ignore */ }
    }
  } catch {
    // The client may disconnect; completed messages are still persisted when done arrives.
  } finally {
    if (!saved && streamed.trim()) {
      const note = options.locale === "fa"
        ? "\n\n_(پاسخ پیش از تکمیل قطع شد.)_"
        : "\n\n_(Response interrupted before completion.)_";
      try {
        await saveMessage({
          threadId: options.threadId,
          role: "assistant",
          content: streamed.trim() + note,
          language: options.locale,
          model: options.model,
        });
      } catch {
        // Persistence is best-effort if the database is unavailable.
      }
    }
    reader.releaseLock();
  }
}
