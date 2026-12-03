"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Compass,
  Loader2,
  Plus,
  RefreshCw,
  Search,
  Settings2,
  Sparkles,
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
  initialCursor,
  initialTotal,
  initialRun,
  locale,
}: {
  initialProjects: Project[];
  initialCursor: string | null;
  initialTotal: number;
  initialRun: DiscoveryRunView | null;
  locale: Locale;
}) {
  const [projects, setProjects] = useState(initialProjects);
  const [cursor, setCursor] = useState(initialCursor);
  const [totalCount, setTotalCount] = useState(initialTotal);
  const [loadingMore, setLoadingMore] = useState(false);
  const [run, setRun] = useState(initialRun);
  const [discovering, setDiscovering] = useState(Boolean(initialRun && ["queued", "running"].includes(initialRun.status)));
  const [addOpen, setAddOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [view, setView] = useState<ViewFilter>("recent");
  const [source, setSource] = useState<SourceFilter>("all");
  const [language, setLanguage] = useState("all");
  const [appliedQuery, setAppliedQuery] = useState("");
  const [notice, setNotice] = useState<string | null>(null);
  const [summaryNotice, setSummaryNotice] = useState<string | null>(null);
  const [generatingSummaries, setGeneratingSummaries] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const sentinelRef = useRef<HTMLDivElement>(null);
  const initializedFilters = useRef(false);
  const requestVersion = useRef(0);

  const runActive = discovering || Boolean(run && ["queued", "running"].includes(run.status));
  const hasProcessing = projects.some((project) => ["queued", "processing", "partial"].includes(project.summaryStatus));

  const languages = useMemo(
    () => Array.from(new Set(projects.map((project) => project.language).filter(Boolean) as string[])).sort(),
    [projects],
  );
  const profile = useMemo(() => buildInterestProfile(projects), [projects]);
  const sort = view === "for-you" ? "recommended" : view === "newest" ? "new" : "recent";
  const listQuery = useMemo(() => {
    const params = new URLSearchParams({ sort, limit: String(PAGE_SIZE) });
    if (appliedQuery) params.set("q", appliedQuery);
    if (source !== "all") params.set("source", source);
    if (language !== "all") params.set("language", language);
    if (view === "manual") params.set("manual", "true");
    return params.toString();
  }, [sort, appliedQuery, source, language, view]);

  const counts = useMemo(() => ({ total: totalCount }), [totalCount]);
  const filtered = projects;

  useEffect(() => {
    const timer = window.setTimeout(() => setAppliedQuery(query.trim()), 250);
    return () => window.clearTimeout(timer);
  }, [query]);

  const fetchFirstPage = useCallback(async (showSpinner = true) => {
    const version = ++requestVersion.current;
    setLoadingMore(false);
    setError(null);
    if (showSpinner) setRefreshing(true);
    try {
      const response = await fetch(`/api/projects?${listQuery}`, { cache: "no-store" });
      if (!response.ok) throw new Error("Project feed unavailable");
      const page = await response.json() as { projects: Project[]; nextCursor: string | null; total: number };
      if (version !== requestVersion.current) return;
      setProjects(page.projects);
      setCursor(page.nextCursor);
      setTotalCount(page.total);
    } catch (loadError) {
      if (version === requestVersion.current) setError(loadError instanceof Error ? loadError.message : t(locale, "errorGeneric"));
    } finally {
      if (version === requestVersion.current && showSpinner) setRefreshing(false);
    }
  }, [listQuery, locale]);

  const refreshPageState = useCallback(async () => {
    const response = await fetch(`/api/projects?${listQuery}`, { cache: "no-store" });
    if (!response.ok) return;
    const page = await response.json() as { projects: Project[]; total: number };
    const freshById = new Map(page.projects.map((project) => [project.id, project]));
    setProjects((current) => current.map((project) => freshById.get(project.id) ?? project));
    setTotalCount(page.total);
  }, [listQuery]);

  const loadMore = useCallback(async () => {
    if (!cursor || loadingMore) return;
    const version = requestVersion.current;
    setLoadingMore(true);
    try {
      const params = new URLSearchParams(listQuery);
      params.set("after", cursor);
      const response = await fetch(`/api/projects?${params.toString()}`, { cache: "no-store" });
      if (!response.ok) throw new Error("Project feed unavailable");
      const page = await response.json() as { projects: Project[]; nextCursor: string | null; total: number | null };
      if (version !== requestVersion.current) return;
      setProjects((current) => {
        const seen = new Set(current.map((project) => project.id));
        return [...current, ...page.projects.filter((project) => !seen.has(project.id))];
      });
      setCursor(page.nextCursor);
      if (page.total !== null) setTotalCount(page.total);
    } catch (loadError) {
      if (version === requestVersion.current) setError(loadError instanceof Error ? loadError.message : t(locale, "errorGeneric"));
    } finally {
      if (version === requestVersion.current) setLoadingMore(false);
    }
  }, [cursor, loadingMore, listQuery, locale]);

  useEffect(() => {
    if (!initializedFilters.current) {
      initializedFilters.current = true;
      return;
    }
    void fetchFirstPage();
  }, [fetchFirstPage]);

  useEffect(() => {
    if (!runActive && !hasProcessing) return;
    let cancelled = false;
    async function poll() {
      try {
        const [, runResponse] = await Promise.all([
          refreshPageState(),
          fetch("/api/discovery", { cache: "no-store" }),
        ]);
        if (cancelled) return;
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
  }, [runActive, hasProcessing, locale, refreshPageState]);

  useEffect(() => {
    const node = sentinelRef.current;
    if (!node || !cursor || loadingMore) return;
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) void loadMore();
    }, { rootMargin: "360px" });
    observer.observe(node);
    return () => observer.disconnect();
  }, [cursor, loadingMore, loadMore]);

  async function refreshFeed() {
    const [, runResponse] = await Promise.all([
      fetchFirstPage(true),
      fetch("/api/discovery", { cache: "no-store" }),
    ]);
    if (runResponse.ok) {
      const data = (await runResponse.json()) as { run: DiscoveryRunView | null };
      setRun(data.run);
      setDiscovering(Boolean(data.run && ["queued", "running"].includes(data.run.status)));
    }
  }

  async function generateMissingSummaries() {
    setGeneratingSummaries(true);
    setSummaryNotice(null);
    setError(null);
    try {
      const response = await fetch("/api/projects/summaries", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ allMissing: true }),
      });
      const result = await response.json() as { queued?: number; cached?: number; deferred?: number; error?: { message?: string } };
      if (!response.ok) throw new Error(result.error?.message ?? t(locale, "errorGeneric"));
      setSummaryNotice(`${formatNumber(result.queued ?? 0, locale)} ${t(locale, "summaryQueuedCount")} · ${formatNumber(result.cached ?? 0, locale)} ${t(locale, "summaryReusedCount")} · ${formatNumber(result.deferred ?? 0, locale)} ${t(locale, "summaryDeferredCount")}`);
      await fetchFirstPage();
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : t(locale, "errorGeneric"));
    } finally {
      setGeneratingSummaries(false);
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
          <Button variant="secondary" size="sm" onClick={generateMissingSummaries} disabled={generatingSummaries || !projects.length} aria-label={t(locale, "generateMissingSummaries")}>
            {generatingSummaries ? <Loader2 size={14} className="animate-spin" /> : <Sparkles size={14} />}
            <span className="hidden sm:inline">{t(locale, "generateMissingSummaries")}</span>
          </Button>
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
        <span className="text-[11px] text-[var(--muted)]">{t(locale, "showing")} {formatNumber(projects.length, locale)} {t(locale, "of")} {formatNumber(counts.total, locale)}</span>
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
      {summaryNotice ? <div className="notice notice-success">{summaryNotice}</div> : null}
      {error ? <div className="notice notice-warning">{error}</div> : null}

      <div className="mt-4 flex items-center justify-between gap-3">
        <h2 className="text-xs font-semibold uppercase tracking-[0.1em] text-[var(--muted)]">{viewLabel}</h2>
        <span className="text-[11px] text-[var(--muted)]">{formatNumber(counts.total, locale)} {t(locale, "resultCount")}</span>
      </div>

      {filtered.length ? (
        <>
          <section className="repo-grid">
            {filtered.map((project) => <ProjectCard key={project.id} project={project} locale={locale} onFeedbackChanged={() => { void refreshPageState(); }} showReason={view === "for-you"} />)}
          </section>
          <div ref={sentinelRef} className="h-6" aria-hidden="true" />
          {cursor ? (
            <div className="mt-2 flex justify-center">
              <Button variant="ghost" size="sm" onClick={() => void loadMore()} disabled={loadingMore}>
                {loadingMore ? <Loader2 size={14} className="animate-spin" /> : null}
                {t(locale, "loadMore")}
              </Button>
            </div>
          ) : null}
          <p className="mt-4 text-center text-[10px] text-[var(--muted)]">{t(locale, "personalizationNote")}</p>
        </>
      ) : (
        <section className="surface mt-4 p-6 text-center">
          <Compass size={19} strokeWidth={1.7} className="mx-auto text-[var(--muted)]" />
          <h2 className="mt-2 text-sm font-semibold">{appliedQuery || source !== "all" || language !== "all" || view === "manual" ? t(locale, "noFilterResults") : t(locale, "noProjects")}</h2>
          <p className="mx-auto mt-1 max-w-md text-xs text-[var(--muted)]">{appliedQuery || source !== "all" || language !== "all" || view === "manual" ? t(locale, "noFilterHint") : t(locale, "noProjectsHint")}</p>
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
