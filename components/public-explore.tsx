"use client";

import Link from "next/link";
import { type FormEvent, useEffect, useMemo, useRef, useState } from "react";
import { Compass, Loader2, Search } from "lucide-react";
import type { Locale } from "@/lib/types";
import type { ProjectPage, ProjectSort, PublicProjectPreview } from "@/lib/projects";
import { t } from "@/lib/i18n";
import { formatNumber } from "@/lib/utils";
import { PublicProjectCard } from "@/components/public-project-card";
import { Button, buttonClass } from "@/components/ui/button";

type PublicPage = ProjectPage<PublicProjectPreview>;

function pageUrl(options: {
  sort: ProjectSort;
  query: string;
  source: string;
  language: string;
  cursor?: string | null;
}): string {
  const params = new URLSearchParams({ sort: options.sort, limit: "24" });
  if (options.query) params.set("q", options.query);
  if (options.source !== "all") params.set("source", options.source);
  if (options.language !== "all") params.set("language", options.language);
  if (options.cursor) params.set("after", options.cursor);
  return `/api/public/projects?${params.toString()}`;
}

export function PublicExplore({ initialPage, locale }: { initialPage: PublicPage; locale: Locale }) {
  const [projects, setProjects] = useState(initialPage.projects);
  const [cursor, setCursor] = useState<string | null>(initialPage.nextCursor);
  const [total, setTotal] = useState(initialPage.total ?? initialPage.projects.length);
  const [query, setQuery] = useState("");
  const [appliedQuery, setAppliedQuery] = useState("");
  const [source, setSource] = useState("all");
  const [language, setLanguage] = useState("all");
  const [sort, setSort] = useState<ProjectSort>("recent");
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const sentinelRef = useRef<HTMLDivElement>(null);
  const firstRender = useRef(true);
  const requestId = useRef(0);

  const languages = useMemo(
    () => Array.from(new Set(projects.map((project) => project.language).filter(Boolean) as string[])).sort(),
    [projects],
  );

  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    const id = ++requestId.current;
    const controller = new AbortController();
    setLoading(true);
    setError(null);
    fetch(pageUrl({ sort, query: appliedQuery, source, language }), { signal: controller.signal, cache: "no-store" })
      .then(async (response) => {
        if (!response.ok) throw new Error("public list unavailable");
        return await response.json() as PublicPage;
      })
      .then((page) => {
        if (id !== requestId.current) return;
        setProjects(page.projects);
        setCursor(page.nextCursor);
        if (page.total !== null) setTotal(page.total);
      })
      .catch(() => {
        if (id === requestId.current && !controller.signal.aborted) setError(t(locale, "publicLoadError"));
      })
      .finally(() => {
        if (id === requestId.current) setLoading(false);
      });
    return () => controller.abort();
  }, [appliedQuery, language, locale, sort, source]);

  async function loadMore() {
    if (!cursor || loadingMore) return;
    const version = requestId.current;
    setLoadingMore(true);
    setError(null);
    try {
      const response = await fetch(pageUrl({ sort, query: appliedQuery, source, language, cursor }), { cache: "no-store" });
      if (!response.ok) throw new Error("public list unavailable");
      const page = await response.json() as PublicPage;
      if (version !== requestId.current) return;
      setProjects((current) => {
        const seen = new Set(current.map((project) => project.id));
        return [...current, ...page.projects.filter((project) => !seen.has(project.id))];
      });
      setCursor(page.nextCursor);
      if (page.total !== null) setTotal(page.total);
    } catch {
      setError(t(locale, "publicLoadError"));
    } finally {
      setLoadingMore(false);
    }
  }

  useEffect(() => {
    const node = sentinelRef.current;
    if (!node || !cursor || loadingMore || loading) return;
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) void loadMore();
    }, { rootMargin: "360px" });
    observer.observe(node);
    return () => observer.disconnect();
  }, [cursor, loading, loadingMore, projects.length, appliedQuery, source, language, sort]);

  function submitSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setAppliedQuery(query.trim());
  }

  return (
    <div className="container-page discover-page">
      <div className="discover-top">
        <div className="discover-heading">
          <h1>{t(locale, "publicExploreTitle")}</h1>
          <p className="hidden sm:block">{t(locale, "publicExploreSubtitle")}</p>
        </div>
        <Link href="/login" className={buttonClass({ variant: "secondary", size: "sm" })}>
          {t(locale, "signInToContinue")}
        </Link>
      </div>

      <div className="discover-meta">
        <span className="meta-stat"><strong>{formatNumber(total, locale)}</strong>{t(locale, "resultCount")}</span>
        <span className="meta-separator" />
        <span className="text-[11px] text-[var(--muted)]">{t(locale, "publicPreviewOnly")}</span>
      </div>

      <form className="discover-toolbar" onSubmit={submitSearch}>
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
        <div className="filters">
          <select className="select discover-select" value={sort} onChange={(event) => setSort(event.target.value as ProjectSort)} aria-label={t(locale, "sortRepositories")}>
            <option value="recent">{t(locale, "recent")}</option>
            <option value="new">{t(locale, "newest")}</option>
            <option value="discovered">{t(locale, "discovered")}</option>
          </select>
          <select className="select discover-select" value={source} onChange={(event) => setSource(event.target.value)} aria-label={t(locale, "source")}>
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
          <Button type="submit" size="sm" variant="ghost">{t(locale, "searchAction")}</Button>
        </div>
      </form>

      {error ? <div className="notice notice-warning" role="status">{error}</div> : null}
      <div className="mt-4 flex items-center justify-between gap-3">
        <h2 className="text-xs font-semibold uppercase tracking-[0.1em] text-[var(--muted)]">{t(locale, "publicExploreTitle")}</h2>
        <span className="text-[11px] text-[var(--muted)]">{formatNumber(total, locale)} {t(locale, "resultCount")}</span>
      </div>

      {projects.length ? (
        <>
          <section className="repo-grid" aria-busy={loading}>
            {projects.map((project) => <PublicProjectCard key={project.id} project={project} locale={locale} />)}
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
        </>
      ) : loading ? (
        <div className="surface mt-4 flex items-center justify-center gap-2 p-8 text-sm text-[var(--muted)]"><Loader2 size={16} className="animate-spin" />{t(locale, "refreshing")}</div>
      ) : (
        <section className="surface mt-4 p-6 text-center">
          <Compass size={19} strokeWidth={1.7} className="mx-auto text-[var(--muted)]" />
          <h2 className="mt-2 text-sm font-semibold">{t(locale, "publicNoProjects")}</h2>
          <p className="mx-auto mt-1 max-w-md text-xs text-[var(--muted)]">{t(locale, "publicNoProjectsHint")}</p>
        </section>
      )}
    </div>
  );
}
