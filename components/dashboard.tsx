"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  Compass,
  Loader2,
  Plus,
  RefreshCw,
  Search,
  Settings2,
  TrendingUp,
} from "lucide-react";
import type { DiscoveryRunView, Locale, Project } from "@/lib/types";
import { t } from "@/lib/i18n";
import { formatNumber } from "@/lib/utils";
import { buildInterestProfile } from "@/lib/recommendations";
import { ProjectCard } from "@/components/project-card";
import { AddRepositoryDialog } from "@/components/add-repository-dialog";
import { TasteMenu } from "@/components/taste-menu";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

type ViewFilter = "recent" | "for-you" | "newest" | "manual";
type SourceFilter = "all" | "trending" | "explore" | "search" | "manual";

const PAGE_SIZE = 24;

export function Dashboard({
  initialProjects,
  initialRun,
  locale,
}: {
  initialProjects: Project[];
  initialRun: DiscoveryRunView | null;
  locale: Locale;
}) {
  const [projects, setProjects] = useState(initialProjects);
  const [run, setRun] = useState(initialRun);
  const [discovering, setDiscovering] = useState(Boolean(initialRun && ["queued", "running"].includes(initialRun.status)));
  const [addOpen, setAddOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [view, setView] = useState<ViewFilter>("recent");
  const [source, setSource] = useState<SourceFilter>("all");
  const [language, setLanguage] = useState("all");
  const [visible, setVisible] = useState(PAGE_SIZE);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const sentinelRef = useRef<HTMLDivElement>(null);

  const runActive = discovering || Boolean(run && ["queued", "running"].includes(run.status));
  const hasProcessing = projects.some((project) => ["queued", "processing", "partial"].includes(project.summaryStatus));

  const languages = useMemo(
    () => Array.from(new Set(projects.map((project) => project.language).filter(Boolean) as string[])).sort(),
    [projects],
  );
  const profile = useMemo(() => buildInterestProfile(projects), [projects]);

  const counts = useMemo(() => ({
    total: projects.length,
    ready: projects.filter((project) => project.summaryStatus === "ready").length,
    working: projects.filter((project) => ["pending", "queued", "processing", "partial"].includes(project.summaryStatus)).length,
    manual: projects.filter((project) => project.isManual).length,
  }), [projects]);

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const result = projects.filter((project) => {
      if (view === "manual" && !project.isManual) return false;
      if (source !== "all" && !project.sources.includes(source) && project.source !== source) return false;
      if (language !== "all" && project.language !== language) return false;
      if (!needle) return true;
      return (
        project.fullName.toLowerCase().includes(needle) ||
        (project.description ?? "").toLowerCase().includes(needle) ||
        project.topics.some((topic) => topic.toLowerCase().includes(needle))
      );
    });
    if (view === "for-you") return result;
    return [...result].sort((a, b) => {
      if (view === "newest") {
        const aTime = a.githubCreatedAt ? new Date(a.githubCreatedAt).getTime() : 0;
        const bTime = b.githubCreatedAt ? new Date(b.githubCreatedAt).getTime() : 0;
        return bTime - aTime || new Date(b.discoveredAt).getTime() - new Date(a.discoveredAt).getTime();
      }
      return new Date(b.pushedAt ?? b.githubUpdatedAt ?? b.discoveredAt).getTime() - new Date(a.pushedAt ?? a.githubUpdatedAt ?? a.discoveredAt).getTime();
    });
  }, [projects, query, view, source, language]);

  useEffect(() => {
    setVisible(PAGE_SIZE);
  }, [query, view, source, language]);

  useEffect(() => {
    if (!runActive && !hasProcessing) return;
    let cancelled = false;
    async function poll() {
      try {
        const [projectsResponse, runResponse] = await Promise.all([
          fetch("/api/projects?sort=recommended", { cache: "no-store" }),
          fetch("/api/discovery", { cache: "no-store" }),
        ]);
        if (cancelled) return;
        if (projectsResponse.ok) {
          const data = (await projectsResponse.json()) as { projects: Project[] };
          setProjects(data.projects);
        }
        if (runResponse.ok) {
          const data = (await runResponse.json()) as { run: DiscoveryRunView | null };
          setRun(data.run);
          if (data.run && !["queued", "running"].includes(data.run.status)) {
            setDiscovering(false);
            if (data.run.status === "failed") setError(data.run.errors[0] ?? t(locale, "discoveryError"));
          }
        }
      } catch {
        // The explicit refresh action remains available.
      }
    }
    void poll();
    const timer = window.setInterval(poll, 3_000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [runActive, hasProcessing, locale]);

  useEffect(() => {
    const node = sentinelRef.current;
    if (!node || visible >= filtered.length) return;
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) setVisible((current) => Math.min(current + PAGE_SIZE, filtered.length));
    }, { rootMargin: "280px" });
    observer.observe(node);
    return () => observer.disconnect();
  }, [filtered.length, visible]);

  async function refreshFeed() {
    setRefreshing(true);
    try {
      const [projectsResponse, runResponse] = await Promise.all([
        fetch("/api/projects?sort=recommended", { cache: "no-store" }),
        fetch("/api/discovery", { cache: "no-store" }),
      ]);
      if (projectsResponse.ok) {
        const data = (await projectsResponse.json()) as { projects: Project[] };
        setProjects(data.projects);
      }
      if (runResponse.ok) {
        const data = (await runResponse.json()) as { run: DiscoveryRunView | null };
        setRun(data.run);
        setDiscovering(Boolean(data.run && ["queued", "running"].includes(data.run.status)));
      }
    } finally {
      setRefreshing(false);
    }
  }

  async function runDiscovery() {
    setDiscovering(true);
    setError(null);
    setNotice(null);
    try {
      const response = await fetch("/api/discovery", { method: "POST" });
      const data = (await response.json().catch(() => ({}))) as { status?: string; retryAfter?: number; error?: { message?: string } };
      if (!response.ok) throw new Error(data.error?.message ?? t(locale, "discoveryError"));
      if (data.status === "cooldown") {
        setDiscovering(false);
        setNotice(`${t(locale, "discoveryCooldown")}${data.retryAfter ? ` (${data.retryAfter}s)` : ""}`);
        return;
      }
      await refreshFeed();
    } catch (discoveryError) {
      setDiscovering(false);
      setError(discoveryError instanceof Error ? discoveryError.message : t(locale, "discoveryError"));
    }
  }

  function onManualQueued(result: { existingProjectId: string | null }) {
    setAddOpen(false);
    setNotice(t(locale, result.existingProjectId ? "repositoryExisting" : "repositoryQueued"));
    setDiscovering(true);
    setError(null);
    void refreshFeed();
  }

  const viewLabel = view === "for-you" ? t(locale, "forYou") : view === "recent" ? t(locale, "recent") : view === "newest" ? t(locale, "newest") : t(locale, "manual");

  return (
    <div className="container-page discover-page">
      <div className="discover-top">
        <div className="discover-heading">
          <h1>{t(locale, "today")}</h1>
          <p className="hidden sm:block">{t(locale, "discoverSubtitle")}</p>
        </div>
        <div className="discover-actions">
          <Button variant="secondary" size="sm" onClick={() => setAddOpen(true)} aria-label={t(locale, "addRepository")}>
            <Plus size={14} />
            <span className="hidden sm:inline">{t(locale, "addRepository")}</span>
          </Button>
          <Button variant="primary" size="sm" onClick={runDiscovery} disabled={runActive}>
            {runActive ? <Loader2 size={14} className="animate-spin" /> : <RefreshCw size={14} />}
            {runActive ? t(locale, "discovering") : t(locale, "discoverAction")}
          </Button>
        </div>
      </div>

      <div className="discover-meta">
        <span className="meta-stat"><strong>{formatNumber(counts.total, locale)}</strong>{t(locale, "resultCount")}</span>
        <span className="meta-separator" />
        <span className="meta-stat"><strong>{formatNumber(counts.ready, locale)}</strong>{t(locale, "summaryReadyShort")}</span>
        <span className="meta-separator" />
        <span className="meta-stat"><strong>{formatNumber(counts.working, locale)}</strong>{t(locale, "inPipeline")}</span>
        <span className="meta-separator" />
        <span className="meta-stat"><strong>{formatNumber(counts.manual, locale)}</strong>{t(locale, "manual")}</span>
      </div>

      <div className="discover-toolbar">
        <div className="search-wrap relative">
          <Search size={14} strokeWidth={1.8} className="pointer-events-none absolute inset-y-0 start-3 my-auto text-[var(--muted)]" />
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            className="input"
            style={{ paddingInlineStart: "2.4rem" }}
            placeholder={t(locale, "searchPlaceholder")}
            aria-label={t(locale, "searchPlaceholder")}
          />
        </div>
        <div className="segments">
          {(["recent", "for-you", "newest", "manual"] as const).map((value) => (
            <button key={value} type="button" className={cn("segment", view === value && "segment-active")} onClick={() => setView(value)}>
              {value === "for-you" ? t(locale, "forYou") : value === "recent" ? t(locale, "recent") : value === "newest" ? t(locale, "newest") : t(locale, "manual")}
            </button>
          ))}
        </div>
        <div className="filters">
          <select className="select discover-select" value={source} onChange={(event) => setSource(event.target.value as SourceFilter)} aria-label={t(locale, "source")}>
            <option value="all">{t(locale, "all")}</option>
            <option value="trending">{t(locale, "trendingSource")}</option>
            <option value="explore">{t(locale, "exploreSource")}</option>
            <option value="search">{t(locale, "searchSource")}</option>
            <option value="manual">{t(locale, "manual")}</option>
          </select>
          <select className="select discover-select" value={language} onChange={(event) => setLanguage(event.target.value)} aria-label={t(locale, "filterLanguage")}>
            <option value="all">{t(locale, "all")}</option>
            {languages.map((value) => <option key={value} value={value}>{value}</option>)}
          </select>
          <TasteMenu profile={profile} locale={locale} />
          <button type="button" className="icon-btn shrink-0" onClick={refreshFeed} aria-label={t(locale, "refreshFeed")} title={t(locale, "refreshFeed")}>
            <RefreshCw size={14} className={refreshing ? "animate-spin" : undefined} />
          </button>
        </div>
      </div>

      <DiscoveryStatus run={run} active={runActive} locale={locale} onRefresh={runDiscovery} />
      {notice ? <div className="notice notice-success">{notice}</div> : null}
      {error ? <div className="notice notice-warning">{error}</div> : null}

      <div className="mt-4 flex items-center justify-between gap-3">
        <h2 className="text-xs font-semibold uppercase tracking-[0.1em] text-[var(--muted)]">{viewLabel}</h2>
        <span className="text-[11px] text-[var(--muted)]">{formatNumber(filtered.length, locale)} {t(locale, "resultCount")}</span>
      </div>

      {filtered.length ? (
        <>
          <section className="repo-grid">
            {filtered.slice(0, visible).map((project) => <ProjectCard key={project.id} project={project} locale={locale} onFeedbackChanged={refreshFeed} showReason={view === "for-you"} />)}
          </section>
          <div ref={sentinelRef} className="h-6" aria-hidden="true" />
          {visible < filtered.length ? (
            <div className="mt-2 flex justify-center">
              <Button variant="ghost" size="sm" onClick={() => setVisible((current) => current + PAGE_SIZE)}>
                {t(locale, "loadMore")}
              </Button>
            </div>
          ) : null}
          <p className="mt-4 text-center text-[10px] text-[var(--muted)]">{t(locale, "personalizationNote")}</p>
        </>
      ) : (
        <section className="surface mt-4 p-6 text-center">
          <Compass size={19} strokeWidth={1.7} className="mx-auto text-[var(--muted)]" />
          <h2 className="mt-2 text-sm font-semibold">{query || source !== "all" || language !== "all" ? t(locale, "noFilterResults") : t(locale, "noProjects")}</h2>
          <p className="mx-auto mt-1 max-w-md text-xs text-[var(--muted)]">{query || source !== "all" || language !== "all" ? t(locale, "noFilterHint") : t(locale, "noProjectsHint")}</p>
          <div className="mt-3 flex justify-center gap-2">
            <Button size="sm" onClick={() => setAddOpen(true)}><Plus size={13} />{t(locale, "addRepository")}</Button>
            <Button size="sm" variant="primary" onClick={runDiscovery} disabled={runActive}><RefreshCw size={13} />{t(locale, "discoverAction")}</Button>
          </div>
        </section>
      )}

      <AddRepositoryDialog open={addOpen} locale={locale} onClose={() => setAddOpen(false)} onQueued={onManualQueued} />
    </div>
  );
}

function DiscoveryStatus({ run, active, locale, onRefresh }: { run: DiscoveryRunView | null; active: boolean; locale: Locale; onRefresh: () => void }) {
  if (!active && (!run || run.status === "succeeded")) return null;
  const failed = run?.status === "failed";
  const title = active ? t(locale, "discoveryRunning") : failed ? t(locale, "discoveryError") : run?.trigger === "repository" ? t(locale, "manualQueuedNotice") : t(locale, "discoveryLast");
  return (
    <section className={cn("discovery-strip flex items-center gap-2", failed && "text-[var(--danger)]")}>
      <span className={cn("discovery-orb", active && "discovery-orb-active")}>
        {active ? <Loader2 size={13} className="animate-spin" /> : failed ? <Settings2 size={13} /> : <TrendingUp size={13} />}
      </span>
      <div className="min-w-0 flex-1">
        <p className="truncate text-[11px] font-semibold text-[var(--text)]">{title}</p>
        <p className="truncate text-[10px] text-[var(--muted)]">
          {run ? `${formatNumber(run.limitCount, locale)} ${t(locale, "discoveryLimit")} · ${formatNumber(run.added, locale)} ${t(locale, "discoveryAdded")} · ${formatNumber(run.queued, locale)} ${t(locale, "discoveryQueuedCount")}` : t(locale, "discoveryNoRun")}
        </p>
      </div>
      {!active && !failed ? <button type="button" className="btn btn-ghost btn-sm" onClick={onRefresh}>{t(locale, "refreshFeed")}</button> : null}
    </section>
  );
}
