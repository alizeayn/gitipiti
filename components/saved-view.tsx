"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { Bookmark, Search } from "lucide-react";
import type { Locale, Project } from "@/lib/types";
import { formatNumber } from "@/lib/utils";
import { t } from "@/lib/i18n";
import { ProjectCard } from "@/components/project-card";
import { buttonClass } from "@/components/ui/button";

export function SavedView({ initialProjects, locale }: { initialProjects: Project[]; locale: Locale }) {
  const [projects, setProjects] = useState(initialProjects);
  const [query, setQuery] = useState("");

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return projects;
    return projects.filter((project) =>
      project.fullName.toLowerCase().includes(needle) ||
      (project.description ?? "").toLowerCase().includes(needle) ||
      project.topics.some((topic) => topic.toLowerCase().includes(needle)),
    );
  }, [projects, query]);

  return (
    <div className="container-page discover-page">
      <div className="discover-top">
        <div className="discover-heading">
          <h1>{t(locale, "savedTitle")}</h1>
          <p className="hidden sm:block">{t(locale, "savedSubtitle")}</p>
        </div>
        <Link href="/" className={buttonClass({ size: "sm", variant: "secondary" })}>
          {t(locale, "browseDiscover")}
        </Link>
      </div>

      <div className="discover-meta">
        <span className="meta-stat"><strong>{formatNumber(projects.length, locale)}</strong>{t(locale, "resultCount")}</span>
        <span className="meta-separator" />
        <span className="meta-stat">{t(locale, "savedSubtitle")}</span>
      </div>

      {projects.length ? (
        <div className="discover-toolbar">
          <div className="search-wrap relative">
            <Search size={14} strokeWidth={1.8} className="pointer-events-none absolute inset-y-0 start-3 my-auto text-[var(--muted)]" />
            <input value={query} onChange={(event) => setQuery(event.target.value)} className="input" style={{ paddingInlineStart: "2.4rem" }} placeholder={t(locale, "searchPlaceholder")} aria-label={t(locale, "searchPlaceholder")} />
          </div>
        </div>
      ) : null}

      {filtered.length ? (
        <section className="repo-grid">
          {filtered.map((project) => (
            <ProjectCard
              key={project.id}
              project={project}
              locale={locale}
              onSavedChanged={(saved) => {
                if (!saved) setProjects((current) => current.filter((item) => item.id !== project.id));
              }}
            />
          ))}
        </section>
      ) : (
        <section className="surface mt-4 p-8 text-center">
          <Bookmark size={20} strokeWidth={1.7} className="mx-auto text-[var(--muted)]" />
          <h2 className="mt-3 text-sm font-semibold">{t(locale, "noSaved")}</h2>
          <p className="mx-auto mt-1 max-w-md text-xs text-[var(--muted)]">{t(locale, "noSavedHint")}</p>
          <Link href="/" className={buttonClass({ size: "sm", variant: "primary", className: "mt-3" })}>{t(locale, "browseDiscover")}</Link>
        </section>
      )}
    </div>
  );
}
