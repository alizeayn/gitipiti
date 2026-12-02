import Link from "next/link";
import { ArrowUpRight, GitFork, Star, TrendingUp } from "lucide-react";
import type { Locale, Project } from "@/lib/types";
import { formatNumber, truncate } from "@/lib/utils";
import { t } from "@/lib/i18n";
import { FeedbackButtons } from "@/components/feedback-buttons";
import { SaveButton } from "@/components/save-button";
import { NewBadge, RelativeTime } from "@/components/relative-time";

function sourceLabel(project: Project, locale: Locale): string {
  if (project.isManual) return t(locale, "manualProject");
  if (project.sources.includes("trending")) return t(locale, "trendingSource");
  if (project.sources.includes("explore")) return t(locale, "exploreSource");
  return t(locale, "searchSource");
}

function statusLabel(project: Project, locale: Locale): string | null {
  if (project.summaryStatus === "ready") return project.summaryOutdated ? t(locale, "updateAvailable") : null;
  if (project.summaryStatus === "partial" || project.summaryStatus === "processing") return t(locale, "summaryProcessing");
  if (project.summaryStatus === "queued") return t(locale, "summaryQueued");
  if (project.summaryStatus === "pending") return t(locale, "deferredAnalysis");
  return null;
}

export function ProjectCard({
  project,
  locale,
  onSavedChanged,
  onFeedbackChanged,
  showReason = false,
}: {
  project: Project;
  locale: Locale;
  onSavedChanged?: (saved: boolean) => void;
  onFeedbackChanged?: () => void;
  showReason?: boolean;
}) {
  const summary = project.summarySections?.overview?.[locale] ?? project.summarySections?.overview?.en;
  const reason = showReason ? project.recommendationReason?.reasons[0] : null;
  const match = showReason && project.recommendationReason?.matches.length && project.recommendationScore > 0 ? Math.round(project.recommendationScore) : null;
  const updated = project.pushedAt ?? project.githubUpdatedAt;
  const state = statusLabel(project, locale);

  return (
    <article className="repo-card group">
      <div className="repo-card-top">
        <span className="repo-source">{sourceLabel(project, locale)}</span>
        {project.trendRank ? <span className="text-[var(--muted)]">#{project.trendRank}</span> : null}
        <NewBadge value={project.githubCreatedAt} locale={locale} />
        {match !== null ? <span className="repo-match">{formatNumber(match, locale)}%</span> : null}
        {state ? <span className="repo-state">{state}</span> : null}
        {updated ? <span className="repo-updated"><RelativeTime value={updated} locale={locale} /></span> : null}
      </div>

      <Link href={`/project/${project.id}`} className="repo-title">
        <bdi dir="ltr">{project.owner}/{project.name}</bdi>
      </Link>

      <p dir="auto" className="repo-description">{project.description || "—"}</p>

      {reason ? <p className="repo-why">{reason}</p> : null}

      {summary ? <p className="repo-summary-text">{truncate(summary, 160)}</p> : null}

      {project.topics.length ? (
        <div className="repo-topics">
          {project.topics.slice(0, 3).map((topic) => <span key={topic} dir="ltr" className="chip">{topic}</span>)}
        </div>
      ) : null}

      <div className="repo-footer">
        <div className="repo-meta">
          {project.language ? <span className="repo-language">{project.language}</span> : null}
          <span className="inline-flex items-center gap-1"><Star size={11} />{formatNumber(project.stars, locale)}</span>
          <span className="hidden items-center gap-1 sm:inline-flex"><GitFork size={11} />{formatNumber(project.forks, locale)}</span>
          {project.starsGained ? <span className="inline-flex items-center gap-1"><TrendingUp size={11} />+{formatNumber(project.starsGained, locale)}</span> : null}
        </div>
        <div className="repo-actions">
          <SaveButton projectId={project.id} initial={project.saved} locale={locale} onChanged={onSavedChanged} />
          <FeedbackButtons projectId={project.id} initial={project.feedback} locale={locale} compact onChanged={() => onFeedbackChanged?.()} />
          <Link href={`/project/${project.id}`} className="repo-open" aria-label={t(locale, "viewProject")}>
            <ArrowUpRight size={14} className="arrow-ne" />
          </Link>
        </div>
      </div>
    </article>
  );
}
