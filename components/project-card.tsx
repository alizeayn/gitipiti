import Link from "next/link";
import { ArrowUpRight, GitFork, Star, TrendingUp } from "lucide-react";
import type { Locale, Project } from "@/lib/types";
import { formatNumber, truncate } from "@/lib/utils";
import { t } from "@/lib/i18n";
import { StatusBadge } from "@/components/status-badge";
import { FeedbackButtons } from "@/components/feedback-buttons";

export function ProjectCard({ project, locale }: { project: Project; locale: Locale }) {
  const summary = project.summarySections?.overview?.[locale] ?? project.summarySections?.overview?.en;
  return (
    <article className="card card-link flex h-full flex-col p-4 md:p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2 text-xs text-[var(--muted)]">
          {project.trendRank ? <span className="mono">#{project.trendRank}</span> : null}
          <span className="chip">{project.source === "search" ? t(locale, "explore") : t(locale, "trending")}</span>
          {project.language ? <span className="chip">{project.language}</span> : null}
        </div>
        <StatusBadge status={project.summaryStatus} locale={locale} />
      </div>

      <div className="mt-3 min-w-0">
        <Link href={`/project/${project.id}`} className="group block">
          <h2 className="truncate text-[17px] font-semibold tracking-tight group-hover:text-[var(--accent)]">
            <bdi dir="ltr">{project.owner}/{project.name}</bdi>
          </h2>
        </Link>
        <p dir="auto" style={{ textAlign: locale === "fa" ? "right" : "left" }} className="mt-1.5 line-clamp-2 min-h-[2.9rem] text-[13px] leading-6 text-[var(--muted)]">
          {project.description || "—"}
        </p>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-[var(--muted)]">
        <span className="inline-flex items-center gap-1"><Star size={13} />{formatNumber(project.stars, locale)}</span>
        <span className="inline-flex items-center gap-1"><GitFork size={13} />{formatNumber(project.forks, locale)}</span>
        {project.starsGained ? (
          <span className="chip chip-accent"><TrendingUp size={12} />+{formatNumber(project.starsGained, locale)} {t(locale, "starsToday")}</span>
        ) : null}
      </div>

      <div className="mt-3 rounded-xl bg-[var(--surface-2)] p-3">
        <p className="text-[12.5px] leading-6 text-[var(--text)]">
          {summary ? truncate(summary, 210) : t(locale, "summaryPending")}
        </p>
      </div>

      {project.topics.length ? (
        <div className="mt-3 flex flex-wrap gap-1.5">
          {project.topics.slice(0, 4).map((topic) => (
            <span key={topic} dir="ltr" className="chip">{topic}</span>
          ))}
        </div>
      ) : null}

      <div className="mt-auto flex items-center justify-between gap-2 pt-4">
        <FeedbackButtons projectId={project.id} initial={project.feedback} locale={locale} compact />
        <Link href={`/project/${project.id}`} className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--accent)]">
          {t(locale, "viewProject")}
          <ArrowUpRight size={13} className="arrow-ne" />
        </Link>
      </div>
    </article>
  );
}
