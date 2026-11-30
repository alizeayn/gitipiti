"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import ReactMarkdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";
import rehypeSanitize from "rehype-sanitize";
import { AlertTriangle, Bot, Loader2, Send, Square, Terminal } from "lucide-react";
import type { ChatMessage } from "@/lib/chat";
import type { Locale } from "@/lib/types";
import { direction, t } from "@/lib/i18n";
import { cn } from "@/lib/utils";

type WorkspaceStatus = "missing" | "queued" | "preparing" | "ready" | "failed";

type WorkspaceView = {
  status: WorkspaceStatus;
  path: string | null;
  error: string | null;
};

export function ProjectChat({ projectId, locale }: { projectId: string; locale: Locale }) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [workspace, setWorkspace] = useState<WorkspaceView>({ status: "missing", path: null, error: null });
  const [loading, setLoading] = useState(true);
  const [draft, setDraft] = useState("");
  const [streaming, setStreaming] = useState(false);
  const [tool, setTool] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [preparing, setPreparing] = useState(false);
  const listRef = useRef<HTMLDivElement>(null);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const response = await fetch(`/api/projects/${projectId}/chat`, { cache: "no-store" });
        if (!response.ok) throw new Error("chat load failed");
        const data = (await response.json()) as {
          messages: ChatMessage[];
          workspace: WorkspaceView;
        };
        if (!cancelled) {
          setMessages(data.messages);
          setWorkspace(data.workspace);
        }
      } catch {
        if (!cancelled) setError(t(locale, "chatError"));
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void load();
    return () => { cancelled = true; };
  }, [projectId, locale]);

  useEffect(() => {
    if (workspace.status === "ready" || workspace.status === "failed") return;
    let cancelled = false;
    const timer = setInterval(async () => {
      try {
        const response = await fetch(`/api/projects/${projectId}/workspace`, { cache: "no-store" });
        if (!response.ok) return;
        const data = (await response.json()) as WorkspaceView;
        if (!cancelled) setWorkspace(data);
      } catch {
        // Keep polling; the user can also press prepare.
      }
    }, 2_500);
    return () => { cancelled = true; clearInterval(timer); };
  }, [projectId, workspace.status]);

  useEffect(() => {
    const node = listRef.current;
    if (node) node.scrollTop = node.scrollHeight;
  }, [messages, streaming, tool]);

  const canAsk = workspace.status === "ready" && !loading && !streaming;
  async function prepare() {
    setPreparing(true);
    setError(null);
    try {
      const response = await fetch(`/api/projects/${projectId}/workspace`, { method: "POST" });
      if (!response.ok) throw new Error("prepare failed");
      setWorkspace({ status: "queued", path: null, error: null });
    } catch {
      setError(t(locale, "chatError"));
    } finally {
      setPreparing(false);
    }
  }

  async function send() {
    const message = draft.trim();
    if (!message || !canAsk) return;
    setDraft("");
    setError(null);
    setStreaming(true);
    setTool(null);
    const tempUser: ChatMessage = {
      id: `temp-user-${Date.now()}`,
      role: "user",
      content: message,
      citations: [],
      language: locale,
      model: null,
      createdAt: new Date().toISOString(),
    };
    const assistantId = `temp-assistant-${Date.now()}`;
    setMessages((current) => [...current, tempUser, {
      id: assistantId,
      role: "assistant",
      content: "",
      citations: [],
      language: locale,
      model: null,
      createdAt: new Date().toISOString(),
    }]);

    const controller = new AbortController();
    abortRef.current = controller;
    try {
      const response = await fetch(`/api/projects/${projectId}/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message, locale }),
        signal: controller.signal,
      });
      if (response.status === 202) {
        setWorkspace((current) => ({ ...current, status: "queued" }));
        setMessages((current) => current.filter((item) => item.id !== tempUser.id && item.id !== assistantId));
        return;
      }
      if (!response.ok || !response.body) {
        const data = (await response.json().catch(() => null)) as { error?: { code?: string } } | null;
        setError(data?.error?.code === "agent_busy" ? t(locale, "chatThinking") : t(locale, "chatError"));
        setMessages((current) => current.filter((item) => item.id !== assistantId));
        return;
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const frames = buffer.split("\n\n");
        buffer = frames.pop() ?? "";
        for (const frame of frames) {
          const line = frame.split("\n").find((part) => part.startsWith("data: "));
          if (!line) continue;
          const event = JSON.parse(line.slice(6)) as {
            type: string;
            delta?: string;
            text?: string;
            name?: string;
            message?: string;
          };
          if (event.type === "token" && event.delta) {
            setMessages((current) => current.map((item) =>
              item.id === assistantId ? { ...item, content: item.content + event.delta } : item,
            ));
          } else if (event.type === "tool") {
            setTool(event.name ?? null);
          } else if (event.type === "tool_end") {
            setTool(null);
          } else if (event.type === "done") {
            setMessages((current) => current.map((item) =>
              item.id === assistantId
                ? { ...item, content: event.text ?? item.content, model: null }
                : item,
            ));
            setTool(null);
          } else if (event.type === "error") {
            setError(event.message || t(locale, "chatError"));
            setMessages((current) => current.filter((item) => item.id !== assistantId));
          }
        }
      }
    } catch (streamError) {
      if (!(streamError instanceof DOMException && streamError.name === "AbortError")) {
        setError(t(locale, "chatError"));
        setMessages((current) => current.filter((item) => item.id !== assistantId));
      }
    } finally {
      setStreaming(false);
      setTool(null);
      abortRef.current = null;
    }
  }

  function stop() {
    abortRef.current?.abort();
    setStreaming(false);
    setTool(null);
  }

  const workspaceLabel =
    workspace.status === "ready"
      ? t(locale, "chatWorkspaceReady")
      : workspace.status === "failed"
        ? t(locale, "chatWorkspaceFailed")
        : workspace.status === "queued"
          ? t(locale, "chatWorkspaceQueued")
          : t(locale, "chatPreparing");

  return (
    <section id="project-chat" className="mt-6 scroll-mt-24">
      <div className="surface overflow-hidden">
        <div className="flex flex-col gap-2 border-b border-[var(--border)] p-4 md:flex-row md:items-center md:justify-between md:p-5">
          <div className="flex items-start gap-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--accent-soft)] text-[var(--accent)]">
              <Bot size={18} />
            </span>
            <div>
              <h2 className="text-sm font-semibold">{t(locale, "chatTitle")}</h2>
              <p className="mt-0.5 text-xs text-[var(--muted)]">{t(locale, "chatSubtitle")}</p>
            </div>
          </div>
          <span className={cn(
            "badge self-start",
            workspace.status === "ready" ? "badge-ready" : workspace.status === "failed" ? "badge-failed" : "badge-processing",
          )}>
            {workspace.status === "ready" ? null : <Loader2 size={12} className={workspace.status === "failed" ? "" : "animate-spin"} />}
            {workspaceLabel}
          </span>
        </div>

        {workspace.status !== "ready" ? (
          <div className="p-4 md:p-5">
            <div className="rounded-xl bg-[var(--surface-2)] p-4 text-xs leading-6 text-[var(--muted)]">
              {workspace.status === "failed" ? workspace.error : t(locale, "chatPreparingHint")}
            </div>
            <button type="button" className="btn mt-3" onClick={prepare} disabled={preparing || workspace.status === "queued" || workspace.status === "preparing"}>
              {preparing ? <Loader2 size={15} className="animate-spin" /> : <Terminal size={15} />}
              {workspace.status === "failed" ? t(locale, "chatRetryWorkspace") : t(locale, "chatPrepare")}
            </button>
          </div>
        ) : null}

        {workspace.status === "ready" ? (
          <>
            <div ref={listRef} className="max-h-[520px] min-h-[220px] space-y-4 overflow-y-auto p-4 md:p-5">
              {loading ? (
                <div className="flex items-center gap-2 text-xs text-[var(--muted)]"><Loader2 size={14} className="animate-spin" /> {t(locale, "chatThinking")}</div>
              ) : messages.length === 0 ? (
                <p className="text-xs leading-6 text-[var(--muted)]">{t(locale, "chatNoMessages")}</p>
              ) : (
                messages.map((message) => <MessageBubble key={message.id} message={message} locale={locale} />)
              )}
              {tool ? (
                <div className="inline-flex items-center gap-1.5 rounded-full bg-[var(--surface-2)] px-2.5 py-1 text-[11px] text-[var(--muted)]">
                  <Terminal size={12} />
                  {t(locale, "chatToolUsed")} <span className="mono">{tool}</span>
                </div>
              ) : null}
            </div>

            <div className="border-t border-[var(--border)] p-3 md:p-4">
              {error ? (
                <div className="mb-2 flex items-center gap-1.5 text-xs text-[var(--danger)]"><AlertTriangle size={13} />{error}</div>
              ) : null}
              <div className="flex items-end gap-2">
                <textarea
                  className="textarea min-h-16 max-h-40 resize-y"
                  rows={2}
                  value={draft}
                  onChange={(event) => setDraft(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
                      event.preventDefault();
                      void send();
                    }
                  }}
                  placeholder={t(locale, "chatPlaceholder")}
                  dir="auto"
                  disabled={!canAsk}
                />
                {streaming ? (
                  <button type="button" className="btn btn-danger h-11 shrink-0" onClick={stop}>
                    <Square size={15} /> {t(locale, "chatStop")}
                  </button>
                ) : (
                  <button type="button" className="btn btn-primary h-11 shrink-0" onClick={send} disabled={!canAsk || !draft.trim()}>
                    <Send size={15} />
                    <span className="hidden sm:inline">{t(locale, "chatSend")}</span>
                  </button>
                )}
              </div>
              <p className="mt-2 text-[10px] leading-5 text-[var(--muted)]">{t(locale, "chatDisclaimer")}</p>
            </div>
          </>
        ) : null}
      </div>
    </section>
  );
}

function MessageBubble({
  message,
  locale,
}: {
  message: ChatMessage;
  locale: Locale;
}) {
  const assistant = message.role === "assistant";
  const detectedLanguage: Locale = /[\u0600-\u06FF]/.test(message.content) ? "fa" : "en";
  const messageLocale: Locale = message.language === "fa" || message.language === "en" ? message.language : detectedLanguage;
  return (
    <div className={cn("flex gap-2", assistant ? "items-start" : "flex-row-reverse items-start")}>
      <span className={cn(
        "mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-[11px] font-bold",
        assistant ? "bg-[var(--accent-soft)] text-[var(--accent)]" : "bg-[var(--surface-3)] text-[var(--muted)]",
      )}>
        {assistant ? <Bot size={14} /> : locale === "fa" ? "شما" : "You"}
      </span>
      <div className={cn(
        "min-w-0 max-w-[92%] rounded-2xl px-3.5 py-2.5 text-[13px] leading-6",
        assistant ? "bg-[var(--surface-2)]" : "bg-[var(--accent)] text-white",
      )}>
        {assistant ? (
          <MarkdownContent content={message.content} language={messageLocale} />
        ) : (
          <p dir="auto" className="whitespace-pre-wrap">{message.content}</p>
        )}
        {assistant && message.citations.length ? (
          <div className="mt-2 flex flex-wrap gap-1.5 border-t border-[var(--border)] pt-2">
            {message.citations.slice(0, 8).map((citation) => (
              <span key={`${citation.path}:${citation.line}`} className="chip mono" dir="ltr">
                {citation.path}:{citation.line}
              </span>
            ))}
          </div>
        ) : null}
      </div>
    </div>
  );
}


function MarkdownContent({ content, language }: { content: string; language: Locale }) {
  const components = useMemo<Components>(() => ({
    p: ({ children }) => <p dir={direction(language)} className="mb-2 last:mb-0">{children}</p>,
    a: ({ children, href }) => (
      <a href={href} target="_blank" rel="noreferrer" className="link-accent break-all">{children}</a>
    ),
    pre: ({ children }) => (
      <pre dir="ltr" className="my-2 overflow-x-auto rounded-xl bg-[var(--surface-2)] p-3 text-left text-[12px] leading-6">
        {children}
      </pre>
    ),
    code: ({ children, className }) => (
      <code dir="ltr" className={cn("code-inline rounded bg-[var(--surface-2)] px-1 py-0.5", className)}>
        {children}
      </code>
    ),
    ul: ({ children }) => <ul className="mb-2 list-disc space-y-1 ps-5">{children}</ul>,
    ol: ({ children }) => <ol className="mb-2 list-decimal space-y-1 ps-5">{children}</ol>,
    li: ({ children }) => <li className="leading-6">{children}</li>,
    h1: ({ children }) => <h3 className="mb-1 mt-3 text-sm font-semibold">{children}</h3>,
    h2: ({ children }) => <h3 className="mb-1 mt-3 text-sm font-semibold">{children}</h3>,
    h3: ({ children }) => <h3 className="mb-1 mt-3 text-sm font-semibold">{children}</h3>,
    table: ({ children }) => <div className="my-2 overflow-x-auto"><table className="w-full text-xs">{children}</table></div>,
    th: ({ children }) => <th className="border-b border-[var(--border)] px-2 py-1 text-start">{children}</th>,
    td: ({ children }) => <td className="border-b border-[var(--border)] px-2 py-1">{children}</td>,
  }), [language]);
  return (
    <div className="chat-markdown" dir={direction(language)}>
      <ReactMarkdown remarkPlugins={[remarkGfm]} rehypePlugins={[rehypeSanitize]} components={components}>
        {content}
      </ReactMarkdown>
    </div>
  );
}
