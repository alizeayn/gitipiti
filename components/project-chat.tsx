"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import ReactMarkdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";
import rehypeSanitize from "rehype-sanitize";
import { AlertTriangle, Bot, CheckCircle2, Loader2, Maximize2, Minimize2, Send, Square, Terminal, X } from "lucide-react";
import type { ChatMessage } from "@/lib/chat";
import type { Locale } from "@/lib/types";
import { detectLanguage } from "@/lib/language";
import { direction, t } from "@/lib/i18n";
import { cn } from "@/lib/utils";

type WorkspaceStatus = "missing" | "queued" | "preparing" | "ready" | "failed";

type WorkspaceView = {
  status: WorkspaceStatus;
  path: string | null;
  error: string | null;
};

type StatusItem = { phase: string; message: string };

type PendingReply = {
  preamble: string;
  statuses: StatusItem[];
  final: string;
};

export function ProjectChat({ projectId, projectName, locale }: { projectId: string; projectName: string; locale: Locale }) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [workspace, setWorkspace] = useState<WorkspaceView>({ status: "missing", path: null, error: null });
  const [loading, setLoading] = useState(true);
  const [draft, setDraft] = useState("");
  const [streaming, setStreaming] = useState(false);
  const [pending, setPending] = useState<PendingReply | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [preparing, setPreparing] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const listRef = useRef<HTMLDivElement>(null);
  const abortRef = useRef<AbortController | null>(null);
  const runIdRef = useRef<string | null>(null);

  useEffect(() => {
    if (!fullscreen) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = previous; };
  }, [fullscreen]);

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
  }, [messages, pending, streaming]);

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
    setPending({ preamble: "", statuses: [], final: "" });
    runIdRef.current = null;
    const tempUser: ChatMessage = {
      id: `temp-user-${Date.now()}`,
      role: "user",
      content: message,
      citations: [],
      language: locale,
      model: null,
      createdAt: new Date().toISOString(),
    };
    setMessages((current) => [...current, tempUser]);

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
        setMessages((current) => current.filter((item) => item.id !== tempUser.id));
        setPending(null);
        return;
      }
      if (!response.ok || !response.body) {
        const data = (await response.json().catch(() => null)) as { error?: { code?: string } } | null;
        setError(data?.error?.code === "agent_busy" ? t(locale, "chatBusy") : t(locale, "chatError"));
        setPending(null);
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
            runId?: string;
            delta?: string;
            text?: string;
            phase?: string;
            message?: string;
            code?: string;
          };
          if (event.type === "start" && event.runId) {
            runIdRef.current = event.runId;
          } else if (event.type === "preamble" && event.text) {
            setPending((current) => current ? { ...current, preamble: event.text! } : current);
          } else if (event.type === "status" && event.phase && event.message) {
            setPending((current) => {
              if (!current) return current;
              const last = current.statuses[current.statuses.length - 1];
              if (last?.message === event.message) return current;
              return { ...current, statuses: [...current.statuses, { phase: event.phase!, message: event.message! }].slice(-5) };
            });
          } else if (event.type === "token" && event.delta) {
            setPending((current) => current ? { ...current, final: current.final + event.delta } : current);
          } else if (event.type === "done") {
            const finalText = (event.text ?? "").trim();
            if (finalText) {
              setMessages((current) => [...current, {
                id: `assistant-${Date.now()}`,
                role: "assistant",
                content: finalText,
                citations: [],
                language: locale,
                model: null,
                createdAt: new Date().toISOString(),
              }]);
            }
            setPending(null);
          } else if (event.type === "error") {
            setError(event.code === "timeout" ? t(locale, "chatTimeout") : t(locale, "chatError"));
            setPending(null);
          }
        }
      }
    } catch (streamError) {
      if (!(streamError instanceof DOMException && streamError.name === "AbortError")) {
        setError(t(locale, "chatError"));
        setPending(null);
      }
    } finally {
      setStreaming(false);
      abortRef.current = null;
    }
  }

  function stop() {
    abortRef.current?.abort();
    if (runIdRef.current) {
      void fetch(`/api/projects/${projectId}/chat/abort`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ runId: runIdRef.current }),
      }).catch(() => {});
    }
    if (pending?.final.trim()) {
      const finalText = pending.final.trim();
      setMessages((current) => [...current, {
        id: `assistant-stopped-${Date.now()}`,
        role: "assistant",
        content: finalText,
        citations: [],
        language: locale,
        model: null,
        createdAt: new Date().toISOString(),
      }]);
    }
    setPending(null);
    setStreaming(false);
  }

  const workspaceLabel =
    workspace.status === "ready"
      ? t(locale, "chatWorkspaceReady")
      : workspace.status === "failed"
        ? t(locale, "chatWorkspaceFailed")
        : workspace.status === "queued"
          ? t(locale, "chatWorkspaceQueued")
          : t(locale, "chatPreparing");

  const content = (
      <div className={cn("overflow-hidden", fullscreen ? "flex h-full min-h-0 flex-col bg-[var(--surface)] md:rounded-2xl md:border md:border-[var(--border)]" : "surface")}>
        {fullscreen ? (
          <div className="flex h-14 shrink-0 items-center justify-between border-b border-[var(--border)] px-4">
            <div className="min-w-0">
              <div className="truncate text-sm font-semibold">{projectName}</div>
              <div className="text-[11px] text-[var(--muted)]">{workspaceLabel}</div>
            </div>
            <button type="button" className="icon-btn" onClick={() => setFullscreen(false)} aria-label="Close full-screen chat">
              <X size={18} />
            </button>
          </div>
        ) : (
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
        )}

        {workspace.status !== "ready" ? (
          <div className="p-4 md:p-5">
            <div className="rounded-xl bg-[var(--surface-2)] p-4 text-xs leading-6 text-[var(--muted)]">
              {workspace.status === "failed" ? workspace.error : t(locale, "chatPreparingHint")}
            </div>
            <button type="button" className="btn mt-3" onClick={prepare} disabled={preparing}>
              {preparing ? <Loader2 size={15} className="animate-spin" /> : <Terminal size={15} />}
              {workspace.status === "failed" ? t(locale, "chatRetryWorkspace") : t(locale, "chatPrepare")}
            </button>
          </div>
        ) : null}

        {workspace.status === "ready" ? (
          <>
            <div ref={listRef} className={cn("space-y-4 overflow-y-auto p-4 md:p-5", fullscreen ? "min-h-0 flex-1" : "max-h-[520px] min-h-[220px]")}>
              {loading ? (
                <div className="flex items-center gap-2 text-xs text-[var(--muted)]"><Loader2 size={14} className="animate-spin" /> {t(locale, "chatThinking")}</div>
              ) : messages.length === 0 ? (
                <p className="text-xs leading-6 text-[var(--muted)]">{t(locale, "chatNoMessages")}</p>
              ) : (
                messages.map((message) => <MessageBubble key={message.id} message={message} locale={locale} />)
              )}
              {pending ? <PendingBubble pending={pending} locale={locale} /> : null}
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
                <button
                  type="button"
                  className="icon-btn h-11 w-11 shrink-0 border border-[var(--border)]"
                  onClick={() => setFullscreen((value) => !value)}
                  aria-label={fullscreen ? "Exit full screen" : "Open full-screen chat"}
                  title={fullscreen ? "Exit full screen" : "Open full-screen chat"}
                >
                  {fullscreen ? <Minimize2 size={16} /> : <Maximize2 size={16} />}
                </button>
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
  );

  if (fullscreen) {
    return (
      <div className="fixed inset-0 z-[100] flex h-[100dvh] flex-col bg-[var(--bg)] p-0 md:p-4">
        {content}
      </div>
    );
  }

  return (
    <section id="project-chat" className="mt-6 scroll-mt-24">
      {content}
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
  const messageLocale: Locale = message.language === "fa" || message.language === "en" ? message.language : detectLanguage(message.content, locale);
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


function PendingBubble({ pending, locale }: { pending: PendingReply; locale: Locale }) {
  const visibleStatuses = pending.statuses.slice(-4);
  return (
    <div className="flex items-start gap-2">
      <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[var(--accent-soft)] text-[var(--accent)]">
        <Bot size={14} />
      </span>
      <div className="min-w-0 max-w-[92%] rounded-2xl bg-[var(--surface-2)] px-3.5 py-2.5 text-[13px] leading-6">
        {pending.preamble ? (
          <p dir={direction(locale)} className="mb-2 text-[var(--text)]">{pending.preamble}</p>
        ) : null}
        {visibleStatuses.length ? (
          <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] px-2.5 py-2">
            {visibleStatuses.map((status, index) => {
              const current = index === visibleStatuses.length - 1;
              return (
                <div key={`${status.phase}-${index}`} className={cn("flex items-start gap-2 text-[11px] leading-5", current ? "text-[var(--text)]" : "text-[var(--muted)]")}>
                  {current ? <Loader2 size={12} className="mt-0.5 shrink-0 animate-spin text-[var(--accent)]" /> : <CheckCircle2 size={12} className="mt-0.5 shrink-0 text-[var(--success)]" />}
                  <span>{status.message}</span>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="flex items-center gap-2 text-[11px] text-[var(--muted)]"><Loader2 size={12} className="animate-spin" />{t(locale, "chatThinking")}</div>
        )}
        {pending.final ? (
          <div className="mt-2">
            <MarkdownContent content={pending.final} language={detectLanguage(pending.final, locale)} />
          </div>
        ) : null}
      </div>
    </div>
  );
}
