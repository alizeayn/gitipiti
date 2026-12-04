import Link from "next/link";
import { ArrowLeft, CalendarDays, ExternalLink, GitFork, Sparkles, Star } from "lucide-react";
import type { Locale } from "@/lib/types";
import type { PublicProjectPreview } from "@/lib/projects";
import { formatDate, formatNumber } from "@/lib/utils";
import { t } from "@/lib/i18n";
import { buttonClass } from "@/components/ui/button";

export function PublicProjectPreviewDetail({ project, locale }: { project: PublicProjectPreview; locale: Locale }) {
  const returnTo = `/project/${project.id}`;
  const loginHref = `/login?next=${encodeURIComponent(returnTo)}`;
  return (
    <div className="container-page py-6 md:py-9">
      <Link href="/" className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--muted)] hover:text-[var(--text)]">
        <ArrowLeft size={14} className="arrow-back" />
        {t(locale, "today")}
      </Link>

      <header className="project-detail-header mt-4 flex flex-col gap-5 md:flex-row md:items-start md:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="chip chip-accent">{t(locale, "publicPreviewOnly")}</span>
            {project.trendRank ? <span className="chip mono">#{project.trendRank}</span> : null}
            {project.sources.map((source) => (
              <span className="chip" key={source}>{source === "trending" ? t(locale, "trendingSource") : source === "explore" ? t(locale, "exploreSource") : source === "manual" ? t(locale, "manualProject") : t(locale, "searchSource")}</span>
            ))}
          </div>
          <h1 className="mt-2 break-words text-2xl font-semibold tracking-tight md:text-3xl">
            <bdi dir="ltr">{project.owner}/{project.name}</bdi>
          </h1>
          <p dir="auto" style={{ textAlign: locale === "fa" ? "right" : "left" }} className="mt-1.5 max-w-3xl text-sm leading-6 text-[var(--muted)]">{project.description || "—"}</p>
          <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-[var(--muted)]">
            <span className="inline-flex items-center gap-1"><Star size={14} />{formatNumber(project.stars, locale)} {t(locale, "stars")}</span>
            <span className="inline-flex items-center gap-1"><GitFork size={14} />{formatNumber(project.forks, locale)} {t(locale, "forks")}</span>
            {project.language ? <span className="chip">{project.language}</span> : null}
            {project.pushedAt ? <span className="inline-flex items-center gap-1"><CalendarDays size={14} />{t(locale, "lastUpdated")} {formatDate(project.pushedAt, locale)}</span> : null}
          </div>
        </div>
        <a href={project.htmlUrl} target="_blank" rel="noreferrer" className={buttonClass({ size: "sm" })}>
          <ExternalLink size={14} />{t(locale, "openGitHub")}
        </a>
        <Link href={loginHref} className={buttonClass({ variant: "primary", size: "sm" })}>
          <Sparkles size={14} />{t(locale, "generateSummary")}
        </Link>
      </header>

      {project.topics.length ? (
        <div className="mt-4 flex flex-wrap gap-1.5">
          {project.topics.slice(0, 12).map((topic) => <span key={topic} dir="ltr" className="chip">{topic}</span>)}
        </div>
      ) : null}

      <section className="surface mt-6 p-5 md:p-6">
        <span className="chip">{t(locale, "publicPreviewOnly")}</span>
        <h2 className="mt-3 text-base font-semibold">{t(locale, "publicSummaryLocked")}</h2>
        <p className="mt-1 max-w-2xl text-sm leading-6 text-[var(--muted)]">{t(locale, "publicSummaryLockedHint")}</p>
        <div className="mt-4 flex flex-wrap gap-2">
          <Link href={loginHref} className={buttonClass({ variant: "primary", size: "sm" })}>{t(locale, "summarySignInCta")}</Link>
        </div>
      </section>
    </div>
  );
}
