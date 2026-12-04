"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { ArrowDown, ArrowUp, ChevronLeft, GitBranch, Loader2, MessageSquare, RefreshCw, Settings2, Square } from "lucide-react";
import type { ChatMessage, ChatProject } from "@/lib/chat";
import type { Locale, Project } from "@/lib/types";
import { detectLanguage } from "@/lib/language";
import { extractCitations } from "@/lib/citations";
import { direction, t } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { MarkdownMessage } from "@/components/markdown-message";
import { ProjectSwitcher } from "@/components/project-switcher";

type WorkspaceStatus = "missing" | "queued" | "preparing" | "ready" | "failed";
type WorkspaceState = {
  status: WorkspaceStatus;
  error: string | null;
  activityStatus?: string;
  lastCheckedAt?: string | null;
  prepareDurationMs?: number | null;
};
type StatusItem = { phase: string; message: string };
type PendingReply = { preamble: string; statuses: StatusItem[]; final: string };

export function ChatConversation({
  project,
  projects,
  initialMessages,
  initialWorkspace,
  locale,
}: {
  project: Project;
  projects: ChatProject[];
  initialMessages: ChatMessage[];
  initialWorkspace: WorkspaceState;
  locale: Locale;
}) {
  const [messages, setMessages] = useState(initialMessages);
  const [workspace, setWorkspace] = useState(initialWorkspace);
  const [draft, setDraft] = useState("");
  const [streaming, setStreaming] = useState(false);
  const [pending, setPending] = useState<PendingReply | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [preparing, setPreparing] = useState(false);
  const [checkingUpdates, setCheckingUpdates] = useState(false);
  const [showJump, setShowJump] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const abortRef = useRef<AbortController | null>(null);
  const runIdRef = useRef<string | null>(null);
  const stickRef = useRef(true);
  const initialScrollDone = useRef(false);

  const ready = workspace.status === "ready";
  const canAsk = ready && !streaming;

  function scrollToBottom(behavior: ScrollBehavior = "auto") {
    const node = scrollRef.current;
    if (!node) return;
    node.scrollTo({ top: node.scrollHeight, behavior });
    stickRef.current = true;
    setShowJump(false);
  }

  function onScroll() {
    const node = scrollRef.current;
    if (!node) return;
    const near = node.scrollHeight - node.scrollTop - node.clientHeight < 96;
    stickRef.current = near;
    setShowJump(!near);
  }

  useEffect(() => {
    const node = scrollRef.current;
    if (!node) return;
    if (!initialScrollDone.current) {
      initialScrollDone.current = true;
      requestAnimationFrame(() => scrollToBottom());
      return;
    }
    if (stickRef.current) {
      requestAnimationFrame(() => scrollToBottom());
    }
  }, [messages, pending]);

  useEffect(() => {
    if (workspace.status === "ready" || workspace.status === "failed") return;
    let cancelled = false;
    const timer = setInterval(async () => {
      try {
        const response = await fetch(`/api/projects/${project.id}/workspace`, { cache: "no-store" });
        if (!response.ok) return;
        const data = (await response.json()) as WorkspaceState;
        if (cancelled) return;
        setWorkspace(data);
        if (data.status === "ready") requestAnimationFrame(() => scrollToBottom());
      } catch {
        // The user can retry explicitly.
      }
    }, 2_500);
    return () => { cancelled = true; clearInterval(timer); };
  }, [project.id, workspace.status]);

  useEffect(() => {
    const node = textareaRef.current;
    if (!node) return;
    node.style.height = "auto";
    node.style.height = `${Math.min(node.scrollHeight, 160)}px`;
  }, [draft]);

  async function checkForUpdates() {
    setCheckingUpdates(true);
    setError(null);
    try {
      const response = await fetch(`/api/projects/${project.id}/workspace`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ refresh: true }),
      });
      if (!response.ok) throw new Error("refresh failed");
      const deadline = Date.now() + 120_000;
      while (Date.now() < deadline) {
        await new Promise((resolve) => setTimeout(resolve, 1_500));
        const statusResponse = await fetch(`/api/projects/${project.id}/workspace`, { cache: "no-store" });
        if (!statusResponse.ok) continue;
        const data = (await statusResponse.json()) as WorkspaceState;
        if (data.status === "ready" || data.status === "failed") {
          setWorkspace(data);
          if (data.status === "failed") setError(data.error ?? t(locale, "chatWorkspaceFailed"));
          break;
        }
      }
    } catch {
      setError(t(locale, "chatError"));
    } finally {
      setCheckingUpdates(false);
    }
  }

  async function prepare() {
    setPreparing(true);
    setError(null);
    try {
      const response = await fetch(`/api/projects/${project.id}/workspace`, { method: "POST" });
      if (!response.ok) throw new Error("prepare failed");
      setWorkspace((current) => ({ ...current, status: "queued", error: null }));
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
    requestAnimationFrame(() => scrollToBottom());

    const controller = new AbortController();
    abortRef.current = controller;
    try {
      const response = await fetch(`/api/projects/${project.id}/chat`, {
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
              return { ...current, statuses: [...current.statuses, { phase: event.phase!, message: event.message! }].slice(-4) };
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
                citations: extractCitations(finalText),
                language: detectLanguage(finalText, locale),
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
      void fetch(`/api/projects/${project.id}/chat/abort`, {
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
        citations: extractCitations(finalText),
        language: detectLanguage(finalText, locale),
        model: null,
        createdAt: new Date().toISOString(),
      }]);
    }
    setPending(null);
    setStreaming(false);
  }

  return (
    <div className="chat-page">
      <aside className="chat-sidebar">
        <Link href="/" className="flex items-center gap-2.5 px-3 py-2">
          <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[var(--accent)] text-white">
            <GitBranch size={16} strokeWidth={2.4} />
          </span>
          <span className="text-sm font-semibold tracking-tight">Gitipiti</span>
        </Link>
        <div className="mt-4 px-3 text-[10px] font-semibold uppercase tracking-[0.14em] text-[var(--muted)]">{t(locale, "chatReadyProjects")}</div>
        <nav className="mt-2 min-h-0 flex-1 space-y-0.5 overflow-y-auto px-2" aria-label={t(locale, "chatReadyProjects")}>
          {projects.map((item) => (
            <Link
              key={item.id}
              href={`/chat/${item.id}`}
              className={cn("chat-sidebar-link", item.id === project.id && "chat-sidebar-link-active")}
            >
              <MessageSquare size={14} className="shrink-0" />
              <span className="min-w-0 flex-1 truncate" dir="ltr">{item.fullName}</span>
            </Link>
          ))}
          {!projects.length ? <p className="px-2 py-3 text-[11px] leading-5 text-[var(--muted)]">{t(locale, "chatNoPreparedProjects")}</p> : null}
        </nav>
        <div className="border-t border-[var(--border)] p-2">
          <Link href="/chat" className="chat-sidebar-link"><MessageSquare size={14} />{t(locale, "chat")}</Link>
          <Link href="/settings" className="chat-sidebar-link"><Settings2 size={14} />{t(locale, "settings")}</Link>
        </div>
      </aside>
      <div className="chat-main">
      <header className="relative flex h-12 shrink-0 items-center gap-2 border-b border-[var(--border)] px-2 md:px-4">
        <Link href="/chat" className="icon-btn shrink-0" aria-label={t(locale, "chat")}>
          <ChevronLeft size={17} className="arrow-back" />
        </Link>
        <div className="pointer-events-none absolute inset-x-0 flex justify-center">
          <div className="pointer-events-auto min-w-0">
            <ProjectSwitcher projects={projects} selectedId={project.id} locale={locale} />
          </div>
        </div>
        <div className="relative z-10 ms-auto flex items-center gap-1.5">
          {workspace.status === "ready" ? (
            <button
              type="button"
              className="icon-btn"
              onClick={checkForUpdates}
              disabled={checkingUpdates}
              aria-label={t(locale, "chatCheckUpdates")}
              title={t(locale, "chatCheckUpdates")}
            >
              <RefreshCw size={14} className={checkingUpdates ? "animate-spin" : undefined} />
            </button>
          ) : null}
          <span className="hidden text-[11px] text-[var(--muted)] sm:block">
            {ready ? workspace.activityStatus === "queued" || workspace.activityStatus === "processing" ? t(locale, "chatActivitySyncing") : null : workspace.status === "failed" ? t(locale, "chatWorkspaceFailed") : t(locale, "chatPreparingRepository")}
          </span>
        </div>
      </header>

      {!ready ? (
        <div className="flex min-h-0 flex-1 items-center justify-center px-4">
          <div className="w-full max-w-md text-center">
            <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--accent-soft)] text-[var(--accent)]">
              <MessageSquare size={22} />
            </span>
            <h1 className="mt-4 text-lg font-semibold" dir="ltr">{project.fullName}</h1>
            <p className="mt-1 text-sm leading-6 text-[var(--muted)]">
              {workspace.status === "failed" ? workspace.error : t(locale, "chatPreparingRepository")}
            </p>
            <button type="button" className="btn btn-primary mt-4" onClick={prepare} disabled={preparing || workspace.status === "queued" || workspace.status === "preparing"}>
              {preparing ? <Loader2 size={15} className="animate-spin" /> : <MessageSquare size={15} />}
              {workspace.status === "failed" ? t(locale, "chatRetry") : t(locale, "chatPrepareShort")}
            </button>
          </div>
        </div>
      ) : (
        <>
          <div className="relative min-h-0 flex-1">
            <div ref={scrollRef} className="chat-scroll h-full" onScroll={onScroll}>
              <div className="chat-content">
                {messages.length === 0 && !pending ? (
                  <div className="chat-empty">
                    <span className="chat-empty-icon"><MessageSquare size={22} /></span>
                    <h2>{t(locale, "chatEmptyTitle")}</h2>
                    <p>{t(locale, "chatEmptySubtitle")}</p>
                    <div className="chat-suggestions">
                      {[t(locale, "chatSuggestion1"), t(locale, "chatSuggestion2"), t(locale, "chatSuggestion3")].map((suggestion) => (
                        <button
                          key={suggestion}
                          type="button"
                          className="chat-suggestion"
                          onClick={() => {
                            setDraft(suggestion);
                            requestAnimationFrame(() => textareaRef.current?.focus());
                          }}
                        >
                          {suggestion}
                        </button>
                      ))}
                    </div>
                  </div>
                ) : null}
                {messages.map((message) => <ChatBubble key={message.id} message={message} locale={locale} />)}
                {pending ? <PendingBubble pending={pending} locale={locale} /> : null}
              </div>
            </div>
            {showJump ? (
              <button type="button" className="absolute inset-x-0 bottom-3 z-10 mx-auto flex w-fit items-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-[11px] font-semibold text-[var(--muted)] shadow-md" onClick={() => scrollToBottom()}>
                <ArrowDown size={13} />
                {t(locale, "chatLatest")}
              </button>
            ) : null}
          </div>

          <div className="chat-composer-shell">
            {error ? <p className="mx-auto mb-2 max-w-[52rem] px-1 text-[11px] text-[var(--danger)]">{error}</p> : null}
            <form className="chat-composer" onSubmit={(event) => { event.preventDefault(); void send(); }}>
              <textarea
                ref={textareaRef}
                rows={1}
                value={draft}
                onChange={(event) => setDraft(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
                    event.preventDefault();
                    void send();
                  }
                }}
                placeholder={t(locale, "chatAskPlaceholder")}
                dir="auto"
                disabled={!canAsk}
                aria-label={t(locale, "chatAskPlaceholder")}
              />
              {streaming ? (
                <button type="button" className="chat-ask-btn" onClick={stop} aria-label={t(locale, "chatStop")}>
                  <Square size={13} />
                </button>
              ) : (
                <button type="submit" className="chat-ask-btn" disabled={!canAsk || !draft.trim()} aria-label={t(locale, "chatSend")} title={t(locale, "chatSend")}>
                  <ArrowUp size={15} strokeWidth={2.2} />
                </button>
              )}
            </form>
          </div>
        </>
      )}
      </div>
    </div>
  );
}

function ChatBubble({ message, locale }: { message: ChatMessage; locale: Locale }) {
  if (message.role === "user") {
    return (
      <div className="chat-message">
        <div dir="auto" className="chat-user-bubble">{message.content}</div>
      </div>
    );
  }
  const messageLocale: Locale = message.language === "fa" || message.language === "en" ? message.language : detectLanguage(message.content, locale);
  return (
    <div className="chat-message">
      <div className="chat-assistant" dir={direction(messageLocale)}>
        <MarkdownMessage content={message.content} language={messageLocale} />
      </div>
      {message.citations.length ? (
        <div className="mt-2">
          <div className="mb-1 text-[10px] font-semibold uppercase tracking-[0.1em] text-[var(--muted)]">{t(locale, "chatSources")}</div>
          <div className="flex flex-wrap gap-1.5">
            {message.citations.slice(0, 10).map((citation) => (
              <span key={`${citation.path}:${citation.line}`} className="chip mono" dir="ltr">{citation.path}:{citation.line}</span>
            ))}
          </div>
        </div>
      ) : null}
    </div>
  );
}

function PendingBubble({ pending, locale }: { pending: PendingReply; locale: Locale }) {
  const finalLanguage = detectLanguage(pending.final || pending.preamble, locale);
  return (
    <div className="chat-message">
      <div className="chat-assistant" dir={direction(finalLanguage)}>
        {pending.preamble ? <p className="mb-3">{pending.preamble}</p> : null}
        {pending.statuses.length ? (
          <div className="mb-3 rounded-xl bg-[var(--surface-2)] px-3 py-2">
            {pending.statuses.map((status, index) => {
              const current = index === pending.statuses.length - 1;
              return (
                <div key={`${status.phase}-${index}`} className={cn("flex items-start gap-2 text-[11px] leading-5", current ? "text-[var(--text)]" : "text-[var(--muted)]")}>
                  {current ? <Loader2 size={12} className="mt-0.5 shrink-0 animate-spin text-[var(--accent)]" /> : <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-[var(--muted)]" />}
                  <span>{status.message}</span>
                </div>
              );
            })}
          </div>
        ) : null}
        {pending.final ? <MarkdownMessage content={pending.final} language={finalLanguage} /> : null}
      </div>
    </div>
  );
}
