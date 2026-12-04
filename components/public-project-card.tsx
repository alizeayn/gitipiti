import Link from "next/link";
import { ArrowUpRight, GitFork, Star } from "lucide-react";
import type { Locale } from "@/lib/types";
import type { PublicProjectPreview } from "@/lib/projects";
import { formatNumber } from "@/lib/utils";
import { t } from "@/lib/i18n";
import { NewBadge, RelativeTime } from "@/components/relative-time";

function sourceLabel(project: PublicProjectPreview, locale: Locale): string {
  if (project.sources.includes("trending")) return t(locale, "trendingSource");
  if (project.sources.includes("explore")) return t(locale, "exploreSource");
  if (project.sources.includes("manual")) return t(locale, "manualProject");
  return t(locale, "searchSource");
}

export function PublicProjectCard({ project, locale }: { project: PublicProjectPreview; locale: Locale }) {
  const updated = project.pushedAt;
  return (
    <article className="repo-card group">
      <div className="repo-card-top">
        <span className="repo-source">{sourceLabel(project, locale)}</span>
        {project.trendRank ? <span className="text-[var(--muted)]">#{project.trendRank}</span> : null}
        <NewBadge value={project.githubCreatedAt} locale={locale} />
        {updated ? <span className="repo-updated"><RelativeTime value={updated} locale={locale} /></span> : null}
      </div>

      <Link href={`/project/${project.id}`} className="repo-title">
        <bdi dir="ltr">{project.owner}/{project.name}</bdi>
      </Link>

      <p dir="auto" className="repo-description">{project.description || "—"}</p>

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
        </div>
        <Link href={`/project/${project.id}`} className="repo-open" aria-label={t(locale, "viewProject")}>
          <ArrowUpRight size={14} className="arrow-ne" />
        </Link>
      </div>
      <div className="mt-3 flex items-center justify-between gap-2 border-t border-[var(--border)] pt-2">
        <span className="text-[10px] text-[var(--muted)]">{t(locale, "publicPreviewOnly")}</span>
        <Link href={`/login?next=${encodeURIComponent(`/project/${project.id}`)}`} className="text-[11px] font-semibold text-[var(--link)]">{t(locale, "publicSummaryLocked")}</Link>
      </div>
    </article>
  );
}
