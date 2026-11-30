"use client";

import { useEffect, useMemo, useState } from "react";
import { AlertTriangle, Loader2, RefreshCw, Search, Sparkles } from "lucide-react";
import type { DiscoveryResult, Locale, Project } from "@/lib/types";
import { t } from "@/lib/i18n";
import { formatNumber } from "@/lib/utils";
import { ProjectCard } from "@/components/project-card";
import { cn } from "@/lib/utils";

type SourceFilter = "all" | "trending" | "search";

export function Dashboard({ initialProjects, locale }: { initialProjects: Project[]; locale: Locale }) {
  const [projects, setProjects] = useState(initialProjects);
  const [discovering, setDiscovering] = useState(false);
  const [query, setQuery] = useState("");
  const [source, setSource] = useState<SourceFilter>("all");
  const [language, setLanguage] = useState("all");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const languages = useMemo(
    () => Array.from(new Set(projects.map((project) => project.language).filter(Boolean) as string[])).sort(),
    [projects],
  );

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return projects.filter((project) => {
      if (source !== "all" && project.source !== source) return false;
      if (language !== "all" && project.language !== language) return false;
      if (!needle) return true;
      return (
        project.fullName.toLowerCase().includes(needle) ||
        (project.description ?? "").toLowerCase().includes(needle) ||
        project.topics.some((topic) => topic.toLowerCase().includes(needle))
      );
    });
  }, [projects, query, source, language]);

  const counts = useMemo(() => {
    return {
      total: projects.length,
      ready: projects.filter((project) => project.summaryStatus === "ready").length,
      working: projects.filter((project) => ["queued", "processing", "pending"].includes(project.summaryStatus)).length,
      blocked: projects.filter((project) => project.summaryStatus === "blocked").length,
    };
  }, [projects]);

  const hasWork = projects.some((project) =>
    ["queued", "processing", "pending"].includes(project.summaryStatus),
  );

  useEffect(() => {
    if (!hasWork) return;
    let cancelled = false;
    const timer = setInterval(async () => {
      try {
        const response = await fetch("/api/projects", { cache: "no-store" });
        if (!response.ok) return;
        const data = (await response.json()) as { projects: Project[] };
        if (!cancelled) setProjects(data.projects);
      } catch {
        // Polling is best-effort; the manual refresh button remains available.
      }
    }, 3_500);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [hasWork]);

  async function runDiscovery() {
    setDiscovering(true);
    setError(null);
    setNotice(null);
    try {
      const response = await fetch("/api/discovery", { method: "POST" });
      const data = (await response.json()) as DiscoveryResult & { error?: { message?: string } };
      if (!response.ok) throw new Error(data.error?.message ?? "Discovery failed");
      setNotice(`${data.upserted} ${t(locale, "resultCount")} · ${data.queued} ${t(locale, "queued")}`);
      const projectsResponse = await fetch("/api/projects", { cache: "no-store" });
      if (projectsResponse.ok) {
        const projectsData = (await projectsResponse.json()) as { projects: Project[] };
        setProjects(projectsData.projects);
      }
      if (data.errors.length) setError(data.errors.slice(0, 2).join(" · "));
    } catch (discoveryError) {
      setError(discoveryError instanceof Error ? discoveryError.message : t(locale, "errorGeneric"));
    } finally {
      setDiscovering(false);
    }
  }

  return (
    <div className="container-page py-6 md:py-9">
      <section className="fade-in">
        <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[var(--accent)]">GitHub intelligence</p>
            <h1 className="mt-1 text-2xl font-semibold tracking-tight md:text-3xl">{t(locale, "today")}</h1>
            <p className="mt-1 max-w-2xl text-sm text-[var(--muted)]">{t(locale, "tagline")}</p>
          </div>
          <button type="button" className="btn btn-primary" onClick={runDiscovery} disabled={discovering}>
            {discovering ? <Loader2 size={16} className="animate-spin" /> : <Sparkles size={16} />}
            {discovering ? t(locale, "discovering") : t(locale, "runDiscovery")}
          </button>
        </div>

        <div className="mt-5 grid grid-cols-2 gap-2 sm:grid-cols-4">
          <Stat label={t(locale, "resultCount")} value={counts.total} locale={locale} />
          <Stat label={t(locale, "summaryReady")} value={counts.ready} tone="success" locale={locale} />
          <Stat label={t(locale, "processing")} value={counts.working} tone="accent" locale={locale} />
          <Stat label={t(locale, "summaryBlocked")} value={counts.blocked} tone="warning" locale={locale} />
        </div>

        {notice ? <div className="mt-4 rounded-xl border border-[color-mix(in_srgb,var(--success)_25%,var(--border))] bg-[var(--success-soft)] px-3 py-2 text-xs text-[var(--success)]">{notice}</div> : null}
        {error ? (
          <div className="mt-4 flex items-start gap-2 rounded-xl border border-[color-mix(in_srgb,var(--warning)_25%,var(--border))] bg-[var(--warning-soft)] px-3 py-2 text-xs text-[var(--warning)]">
            <AlertTriangle size={14} className="mt-0.5 shrink-0" />
            <span>{error}</span>
          </div>
        ) : null}
      </section>

      <section className="mt-6 flex flex-col gap-2.5 md:flex-row md:items-center">
        <div className="relative flex-1">
          <Search size={15} className="pointer-events-none absolute inset-y-0 start-3.5 my-auto text-[var(--muted)]" />
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            className="input"
            style={{ paddingInlineStart: "2.75rem" }}
            placeholder={t(locale, "searchPlaceholder")}
            aria-label={t(locale, "searchPlaceholder")}
          />
        </div>
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 md:pb-0">
          {(["all", "trending", "search"] as const).map((value) => (
            <button
              key={value}
              type="button"
              className={cn("btn btn-ghost whitespace-nowrap", source === value && "bg-[var(--surface-2)] text-[var(--text)]")}
              onClick={() => setSource(value)}
            >
              {value === "all" ? t(locale, "all") : value === "trending" ? t(locale, "trending") : t(locale, "explore")}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-2">
          <select
            className="select flex-1 md:w-44"
            value={language}
            onChange={(event) => setLanguage(event.target.value)}
            aria-label={t(locale, "filterLanguage")}
          >
            <option value="all">{t(locale, "all")}</option>
            {languages.map((value) => <option key={value} value={value}>{value}</option>)}
          </select>
          <button
            type="button"
            className="btn w-11 shrink-0 px-0"
            onClick={async () => {
              const response = await fetch("/api/projects", { cache: "no-store" });
              if (response.ok) {
                const data = (await response.json()) as { projects: Project[] };
                setProjects(data.projects);
              }
            }}
            aria-label={t(locale, "refresh")}
            title={t(locale, "refresh")}
          >
            <RefreshCw size={15} />
          </button>
        </div>
      </section>

      {filtered.length ? (
        <section className="mt-4 grid-cards">
          {filtered.map((project) => <ProjectCard key={project.id} project={project} locale={locale} />)}
        </section>
      ) : (
        <section className="surface mt-6 p-8 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--accent-soft)] text-[var(--accent)]">
            <Sparkles size={22} />
          </div>
          <h2 className="mt-3 text-base font-semibold">{t(locale, "noProjects")}</h2>
          <p className="mx-auto mt-1 max-w-md text-sm text-[var(--muted)]">{t(locale, "noProjectsHint")}</p>
          <button type="button" className="btn btn-primary mt-4" onClick={runDiscovery} disabled={discovering}>
            {discovering ? <Loader2 size={16} className="animate-spin" /> : <Sparkles size={16} />}
            {discovering ? t(locale, "discovering") : t(locale, "runDiscovery")}
          </button>
        </section>
      )}
    </div>
  );
}

function Stat({ label, value, tone = "default", locale }: { label: string; value: number; tone?: "default" | "success" | "accent" | "warning"; locale: Locale }) {
  const color =
    tone === "success" ? "var(--success)" : tone === "accent" ? "var(--accent)" : tone === "warning" ? "var(--warning)" : "var(--text)";
  return (
    <div className="surface px-3 py-2.5">
      <div className="text-[11px] text-[var(--muted)]">{label}</div>
      <div className="mt-0.5 text-xl font-semibold" style={{ color }}>{formatNumber(value, locale)}</div>
    </div>
  );
}
