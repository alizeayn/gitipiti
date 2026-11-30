"use client";

import { useEffect, useMemo, useState } from "react";
import {
  CheckCircle2,
  Clock3,
  Compass,
  Layers3,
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
import { formatDate, formatNumber } from "@/lib/utils";
import { buildInterestProfile } from "@/lib/recommendations";
import { ProjectCard } from "@/components/project-card";
import { AddRepositoryDialog } from "@/components/add-repository-dialog";
import { cn } from "@/lib/utils";

type ViewFilter = "for-you" | "all" | "fresh" | "manual";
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
  const [view, setView] = useState<ViewFilter>("for-you");
  const [source, setSource] = useState<SourceFilter>("all");
  const [language, setLanguage] = useState("all");
  const [visible, setVisible] = useState(PAGE_SIZE);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const runActive = discovering || Boolean(run && ["queued", "running"].includes(run.status));
  const hasProcessing = projects.some((project) => ["queued", "processing"].includes(project.summaryStatus));

  const languages = useMemo(
    () => Array.from(new Set(projects.map((project) => project.language).filter(Boolean) as string[])).sort(),
    [projects],
  );
  const profile = useMemo(() => buildInterestProfile(projects), [projects]);

  const counts = useMemo(() => ({
    total: projects.length,
    ready: projects.filter((project) => project.summaryStatus === "ready").length,
    working: projects.filter((project) => ["pending", "queued", "processing"].includes(project.summaryStatus)).length,
    manual: projects.filter((project) => project.isManual).length,
  }), [projects]);

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const now = Date.now();
    return projects
      .filter((project) => {
        if (view === "manual" && !project.isManual) return false;
        if (view === "fresh") {
          const date = project.lastDiscoveredAt ?? project.discoveredAt;
          if (now - new Date(date).getTime() > 14 * 86_400_000) return false;
        }
        if (source !== "all" && !project.sources.includes(source) && project.source !== source) return false;
        if (language !== "all" && project.language !== language) return false;
        if (!needle) return true;
        return (
          project.fullName.toLowerCase().includes(needle) ||
          (project.description ?? "").toLowerCase().includes(needle) ||
          project.topics.some((topic) => topic.toLowerCase().includes(needle))
        );
      })
      .sort((a, b) => {
        if (view === "all") return new Date(b.lastDiscoveredAt ?? b.discoveredAt).getTime() - new Date(a.lastDiscoveredAt ?? a.discoveredAt).getTime();
        return b.recommendationScore - a.recommendationScore || new Date(b.lastDiscoveredAt ?? b.discoveredAt).getTime() - new Date(a.lastDiscoveredAt ?? a.discoveredAt).getTime();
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
          fetch("/api/projects", { cache: "no-store" }),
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
            else if (data.run.trigger !== "repository") {
              setNotice(null);
            }
          }
        }
      } catch {
        // The manual refresh action remains available.
      }
    }
    void poll();
    const timer = window.setInterval(poll, 3_000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [runActive, hasProcessing, locale]);

  async function refreshFeed() {
    setRefreshing(true);
    try {
      const [projectsResponse, runResponse] = await Promise.all([
        fetch("/api/projects", { cache: "no-store" }),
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
      const data = (await response.json().catch(() => ({}))) as { status?: string; candidateLimit?: number; retryAfter?: number; error?: { message?: string } };
      if (!response.ok) throw new Error(data.error?.message ?? t(locale, "discoveryError"));
      if (data.status === "cooldown") {
        setDiscovering(false);
        setNotice(`${t(locale, "discoveryCooldown")}${data.retryAfter ? ` (${data.retryAfter}s)` : ""}`);
        return;
      }
      setNotice(null);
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

  return (
    <div className="container-page discover-page py-6 md:py-9">
      <section className="discover-hero fade-in">
        <div className="discover-hero-copy">
          <p className="eyebrow">{t(locale, "discoverEyebrow")}</p>
          <h1 className="discover-title">{t(locale, "discoverTitle")}</h1>
          <p className="discover-subtitle">{t(locale, "discoverSubtitle")}</p>
          <div className="mt-5 flex flex-wrap items-center gap-2">
            <button type="button" className="btn btn-primary" onClick={runDiscovery} disabled={runActive}>
              {runActive ? <Loader2 size={16} className="animate-spin" /> : <Sparkles size={16} />}
              {runActive ? t(locale, "discovering") : t(locale, "runDiscovery")}
            </button>
            <button type="button" className="btn" onClick={() => setAddOpen(true)}>
              <Plus size={16} />
              {t(locale, "addRepository")}
            </button>
          </div>
        </div>

        <aside className="taste-card">
          <div className="flex items-center gap-2 text-xs font-semibold text-[var(--accent)]">
            <Compass size={15} />
            {t(locale, "tasteTitle")}
          </div>
          <p className="mt-1 text-xs leading-5 text-[var(--muted)]">{t(locale, "tasteSubtitle")}</p>
          {profile.feedbackCount ? (
            <>
              <p className="mt-3 text-xs text-[var(--muted)]">
                {t(locale, "tasteLearning")} {formatNumber(profile.likedCount, locale)} {t(locale, "like")} · {formatNumber(profile.dislikedCount, locale)} {t(locale, "dislike")}
              </p>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {profile.topSignals.slice(0, 5).map((signal) => (
                  <span key={signal.key} className="chip" dir="auto">{signal.label}</span>
                ))}
              </div>
            </>
          ) : (
            <p className="mt-3 text-xs leading-5 text-[var(--text)]">{t(locale, "tasteEmpty")}</p>
          )}
          <p className="mt-3 border-t border-[var(--border)] pt-3 text-[11px] leading-5 text-[var(--muted)]">
            {t(locale, "tasteExploration")}
          </p>
        </aside>
      </section>

      <section className="mt-5 grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Stat icon={<Layers3 size={15} />} label={t(locale, "totalProjects")} value={counts.total} locale={locale} />
        <Stat icon={<CheckCircle2 size={15} />} label={t(locale, "summaryReadyShort")} value={counts.ready} tone="success" locale={locale} />
        <Stat icon={<Clock3 size={15} />} label={t(locale, "inPipeline")} value={counts.working} tone="accent" locale={locale} />
        <Stat icon={<Compass size={15} />} label={t(locale, "manual")} value={counts.manual} locale={locale} />
      </section>

      <DiscoveryStatus run={run} active={runActive} locale={locale} onRefresh={runDiscovery} />

      {notice ? <div className="notice notice-success mt-4">{notice}</div> : null}
      {error ? <div className="notice notice-warning mt-4">{error}</div> : null}

      <section className="discover-toolbar mt-6">
        <div className="relative min-w-0 flex-1">
          <Search size={15} className="pointer-events-none absolute inset-y-0 start-3.5 my-auto text-[var(--muted)]" />
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            className="input ps-10"
            style={{ paddingInlineStart: "2.75rem" }}
            placeholder={t(locale, "searchPlaceholder")}
            aria-label={t(locale, "searchPlaceholder")}
          />
        </div>
        <div className="flex items-center gap-1 overflow-x-auto pb-1 md:pb-0">
          {(["for-you", "all", "fresh", "manual"] as const).map((value) => (
            <button
              key={value}
              type="button"
              className={cn("segment", view === value && "segment-active")}
              onClick={() => setView(value)}
            >
              {value === "for-you" ? t(locale, "forYou") : value === "all" ? t(locale, "allProjects") : value === "fresh" ? t(locale, "fresh") : t(locale, "manual")}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-2">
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
          <button type="button" className="icon-btn border border-[var(--border)] bg-[var(--surface)]" onClick={refreshFeed} aria-label={t(locale, "refreshFeed")} title={t(locale, "refreshFeed")}>
            <RefreshCw size={15} className={refreshing ? "animate-spin" : undefined} />
          </button>
        </div>
      </section>

      <div className="mt-4 flex items-center justify-between gap-3">
        <h2 className="text-sm font-semibold">{view === "for-you" ? t(locale, "forYou") : view === "manual" ? t(locale, "manual") : view === "fresh" ? t(locale, "fresh") : t(locale, "allProjects")}</h2>
        <span className="text-[11px] text-[var(--muted)]">{formatNumber(filtered.length, locale)} {t(locale, "resultCount")}</span>
      </div>

      {filtered.length ? (
        <>
          <section className="grid-cards mt-3">
            {filtered.slice(0, visible).map((project) => <ProjectCard key={project.id} project={project} locale={locale} onFeedbackChanged={refreshFeed} />)}
          </section>
          {visible < filtered.length ? (
            <div className="mt-6 flex justify-center">
              <button type="button" className="btn" onClick={() => setVisible((current) => current + PAGE_SIZE)}>
                {t(locale, "loadMore")}
                <span className="mono text-[var(--muted)]">{formatNumber(filtered.length - visible, locale)}</span>
              </button>
            </div>
          ) : null}
          <p className="mt-6 text-center text-[11px] text-[var(--muted)]">{t(locale, "personalizationNote")}</p>
        </>
      ) : (
        <section className="surface mt-5 p-8 text-center">
          <Compass size={24} className="mx-auto text-[var(--accent)]" />
          <h2 className="mt-3 text-base font-semibold">{query || source !== "all" || language !== "all" ? t(locale, "noFilterResults") : t(locale, "noProjects")}</h2>
          <p className="mx-auto mt-1 max-w-md text-sm text-[var(--muted)]">{query || source !== "all" || language !== "all" ? t(locale, "noFilterHint") : t(locale, "noProjectsHint")}</p>
          <div className="mt-4 flex justify-center gap-2">
            <button type="button" className="btn" onClick={() => setAddOpen(true)}><Plus size={15} />{t(locale, "addRepository")}</button>
            <button type="button" className="btn btn-primary" onClick={runDiscovery} disabled={runActive}><Sparkles size={15} />{t(locale, "runDiscovery")}</button>
          </div>
        </section>
      )}

      <AddRepositoryDialog open={addOpen} locale={locale} onClose={() => setAddOpen(false)} onQueued={onManualQueued} />
    </div>
  );
}

function DiscoveryStatus({
  run,
  active,
  locale,
  onRefresh,
}: {
  run: DiscoveryRunView | null;
  active: boolean;
  locale: Locale;
  onRefresh: () => void;
}) {
  if (!run && !active) return null;
  const failed = run?.status === "failed";
  const title = active ? t(locale, "discoveryRunning") : run?.trigger === "repository" ? t(locale, "manualQueuedNotice") : t(locale, "discoveryLast");
  return (
    <section className={cn("discovery-strip mt-4", failed && "discovery-strip-warning")}>
      <div className="flex min-w-0 items-center gap-2.5">
        <span className={cn("discovery-orb", active && "discovery-orb-active")}>
          {active ? <Loader2 size={15} className="animate-spin" /> : failed ? <Settings2 size={15} /> : <TrendingUp size={15} />}
        </span>
        <div className="min-w-0">
          <p className="truncate text-xs font-semibold">{title}</p>
          <p className="truncate text-[11px] text-[var(--muted)]">
            {run ? `${formatNumber(run.limitCount, locale)} ${t(locale, "discoveryLimit")} · ${formatNumber(run.added, locale)} ${t(locale, "discoveryAdded")} · ${formatNumber(run.queued, locale)} ${t(locale, "discoveryQueuedCount")}${run.deferred ? ` · ${formatNumber(run.deferred, locale)} ${t(locale, "discoveryDeferred")}` : ""}` : t(locale, "discoveryNoRun")}
          </p>
        </div>
      </div>
      <div className="flex shrink-0 items-center gap-2">
        {run?.sources?.length ? <span className="hidden text-[10px] text-[var(--muted)] sm:inline">{run.sources.length} {t(locale, "discoverySources")}</span> : null}
        {!active ? <button type="button" className="btn btn-ghost min-h-8 px-2 text-[11px]" onClick={onRefresh}><RefreshCw size={12} />{t(locale, "runDiscovery")}</button> : null}
      </div>
    </section>
  );
}

function Stat({
  icon,
  label,
  value,
  tone = "default",
  locale,
}: {
  icon: React.ReactNode;
  label: string;
  value: number;
  tone?: "default" | "success" | "accent";
  locale: Locale;
}) {
  const color = tone === "success" ? "var(--success)" : tone === "accent" ? "var(--accent)" : "var(--text)";
  return (
    <div className="stat-card">
      <div className="flex items-center gap-1.5 text-[11px] text-[var(--muted)]">{icon}{label}</div>
      <div className="mt-1 text-xl font-semibold" style={{ color }}>{formatNumber(value, locale)}</div>
    </div>
  );
}
