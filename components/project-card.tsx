import Link from "next/link";
import { ArrowUpRight, Compass, GitFork, Sparkles, Star, TrendingUp } from "lucide-react";
import type { Locale, Project } from "@/lib/types";
import { formatNumber, truncate } from "@/lib/utils";
import { t } from "@/lib/i18n";
import { StatusBadge } from "@/components/status-badge";
import { NewBadge, RelativeTime } from "@/components/relative-time";
import { FeedbackButtons } from "@/components/feedback-buttons";

function sourceLabel(project: Project, locale: Locale): string {
  if (project.isManual) return t(locale, "manualProject");
  if (project.sources.includes("trending")) return t(locale, "trendingSource");
  if (project.sources.includes("explore")) return t(locale, "exploreSource");
  return t(locale, "searchSource");
}

export function ProjectCard({ project, locale, onFeedbackChanged }: { project: Project; locale: Locale; onFeedbackChanged?: () => void }) {
  const summary = project.summarySections?.overview?.[locale] ?? project.summarySections?.overview?.en;
  const reason = project.recommendationReason?.reasons[0];
  const isExploration = project.recommendationReason?.explorationSlot;
  const match = project.recommendationReason?.matches.length && project.recommendationScore > 0 ? Math.round(project.recommendationScore) : null;
  const updated = project.pushedAt ?? project.githubUpdatedAt;

  return (
    <article className="project-card group">
      <div className="flex items-start justify-between gap-2">
        <div className="flex min-w-0 flex-wrap items-center gap-1.5 text-[11px] text-[var(--muted)]">
          <span className="project-source" dir="auto">{sourceLabel(project, locale)}</span>
          {project.trendRank ? <span className="project-rank mono">#{project.trendRank}</span> : null}
          <NewBadge value={project.githubCreatedAt} locale={locale} />
          {isExploration ? (
            <span className="project-source project-source-explore"><Compass size={11} />{t(locale, "tasteExplore")}</span>
          ) : null}
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          {match !== null ? (
            <span className="match-pill" title={t(locale, "personalizationNote")}>
              <Sparkles size={11} />
              {formatNumber(match, locale)}%
            </span>
          ) : null}
          <StatusBadge status={project.summaryStatus} locale={locale} />
        </div>
      </div>

      <Link href={`/project/${project.id}`} className="mt-3 block min-w-0">
        <h2 className="truncate text-[16.5px] font-semibold tracking-tight transition-colors group-hover:text-[var(--accent)]">
          <bdi dir="ltr">{project.owner}/{project.name}</bdi>
        </h2>
        <p dir="auto" className="mt-1.5 line-clamp-2 min-h-[2.8rem] text-[12.5px] leading-[1.65] text-[var(--muted)]">
          {project.description || "—"}
        </p>
      </Link>

      {reason ? (
        <p className="mt-3 flex items-start gap-1.5 text-[11.5px] leading-5 text-[var(--accent)]">
          <Sparkles size={13} className="mt-0.5 shrink-0" />
          <span>{reason}</span>
        </p>
      ) : null}

      <div className="project-summary">
        <p className="line-clamp-2 text-[12.5px] leading-6 text-[var(--text)]">
          {summary ? truncate(summary, 180) : t(locale, project.summaryStatus === "pending" ? "deferredAnalysis" : project.summaryStatus === "queued" || project.summaryStatus === "partial" ? "summaryPending" : "summaryNotReady")}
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
        <div className="flex min-w-0 items-center gap-2 text-[11px] text-[var(--muted)]">
          {project.language ? <span className="project-language">{project.language}</span> : null}
          <span className="inline-flex items-center gap-1"><Star size={12} />{formatNumber(project.stars, locale)}</span>
          <span className="hidden items-center gap-1 sm:inline-flex"><GitFork size={12} />{formatNumber(project.forks, locale)}</span>
          {project.starsGained ? <span className="inline-flex items-center gap-1 text-[var(--accent)]"><TrendingUp size={12} />+{formatNumber(project.starsGained, locale)}</span> : null}
          {updated ? <span className="hidden text-[var(--muted)] sm:inline">{t(locale, "updated")} <RelativeTime value={updated} locale={locale} /></span> : null}
        </div>
        <div className="flex shrink-0 items-center gap-1">
          <FeedbackButtons projectId={project.id} initial={project.feedback} locale={locale} compact onChanged={() => onFeedbackChanged?.()} />
          <Link href={`/project/${project.id}`} className="card-open" aria-label={t(locale, "viewProject")}>
            <ArrowUpRight size={15} className="arrow-ne" />
          </Link>
        </div>
      </div>
    </article>
  );
}
