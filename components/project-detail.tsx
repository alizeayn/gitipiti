"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  BookOpen,
  CalendarDays,
  ExternalLink,
  GitFork,
  Loader2,
  MessageSquare,
  RefreshCw,
  Sparkles,
  Star,
} from "lucide-react";
import type { Locale, Project } from "@/lib/types";
import { direction, t } from "@/lib/i18n";
import { formatDate, formatNumber } from "@/lib/utils";
import { StatusBadge } from "@/components/status-badge";
import { FeedbackButtons } from "@/components/feedback-buttons";
import { SaveButton } from "@/components/save-button";
import { Button, buttonClass } from "@/components/ui/button";

const sectionKeys = ["overview", "problem", "status", "traction", "stack", "architecture", "contribution"] as const;
const sectionLabelKeys = {
  overview: "overview",
  problem: "problem",
  status: "status",
  traction: "traction",
  stack: "stack",
  architecture: "architecture",
  contribution: "contribution",
} as const;

type SetupReason = "missing_key" | "provider" | "model" | "budget";

const setupMessageKeys = {
  missing_key: "summarySetupMissingKey",
  provider: "summarySetupProvider",
  model: "summarySetupModel",
  budget: "summaryBudgetReached",
} as const;

export function ProjectDetail({ initialProject, locale }: { initialProject: Project; locale: Locale }) {
  const [project, setProject] = useState(initialProject);
  const [retrying, setRetrying] = useState(false);
  const [retryError, setRetryError] = useState<string | null>(null);
  const [summaryNotice, setSummaryNotice] = useState<string | null>(null);
  const [setupReason, setSetupReason] = useState<SetupReason | null>(null);

  const hasSummary = Boolean(project.summarySections);
  const waiting = ["queued", "processing", "partial"].includes(project.summaryStatus);
  const score = project.recommendationScore > 0 ? Math.round(project.recommendationScore) : null;
  const reasons = project.recommendationReason?.reasons ?? [];

  useEffect(() => {
    if (!waiting) return;
    let cancelled = false;
    const timer = setInterval(async () => {
      try {
        const response = await fetch(`/api/projects/${project.id}`, { cache: "no-store" });
        if (!response.ok) return;
        const data = (await response.json()) as { project: Project };
        if (!cancelled) setProject(data.project);
      } catch {
        // Keep the current state; the user can retry.
      }
    }, 3_000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [project.id, waiting]);

  async function reloadProject() {
    const response = await fetch(`/api/projects/${project.id}`, { cache: "no-store" });
    if (!response.ok) return;
    const data = (await response.json()) as { project: Project };
    setProject(data.project);
  }

  async function requestSummary() {
    setRetrying(true);
    setRetryError(null);
    setSummaryNotice(null);
    setSetupReason(null);
    try {
      const response = await fetch(`/api/projects/${project.id}/regenerate`, { method: "POST" });
      const result = (await response.json().catch(() => ({}))) as {
        status?: "cached" | "queued" | "in_progress" | "blocked";
        reason?: SetupReason | "in_progress";
        error?: { reason?: SetupReason; message?: string };
      };
      if (!response.ok) {
        const reason = result.error?.reason;
        if (reason) {
          setSetupReason(reason);
        } else {
          setRetryError(result.error?.message ?? t(locale, "errorGeneric"));
        }
        return;
      }
      if (result.status === "cached") {
        await reloadProject();
        setSummaryNotice(t(locale, "summaryCurrent"));
      } else if (result.status === "blocked") {
        setSetupReason(result.reason === "budget" ? "budget" : "provider");
      } else if (result.status === "queued") {
        setProject((current) => ({ ...current, summaryStatus: "queued", summaryError: null }));
        setSummaryNotice(t(locale, "summaryRequested"));
      } else if (result.status === "in_progress") {
        setSummaryNotice(t(locale, "summaryInProgress"));
      }
    } catch {
      setRetryError(t(locale, "errorGeneric"));
    } finally {
      setRetrying(false);
    }
  }

  return (
    <div className="container-page py-6 md:py-9">
      <Link href="/" className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--muted)] hover:text-[var(--text)]">
        <ArrowLeft size={14} className="arrow-back" />
        {t(locale, "backToToday")}
      </Link>

      <header className="project-detail-header mt-4 flex flex-col gap-5 md:flex-row md:items-start md:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            {project.isManual ? <span className="chip chip-accent">{t(locale, "manualProject")}</span> : <span className="chip chip-accent">{project.sources.includes("trending") ? t(locale, "trendingSource") : project.sources.includes("explore") ? t(locale, "exploreSource") : t(locale, "searchSource")}</span>}
            {project.trendRank ? <span className="chip mono">#{project.trendRank}</span> : null}
            {score !== null ? <span className="match-pill">{formatNumber(score, locale)}% {t(locale, "match")}</span> : null}
            {project.summaryOutdated && hasSummary ? <span className="chip">{t(locale, "summaryOutdated")}</span> : null}
            {project.summaryModel && project.summarySections ? <span className="chip mono" title={t(locale, "generatedBy")}>{project.summaryModel}</span> : null}
            {hasSummary ? <StatusBadge status={project.summaryStatus} locale={locale} /> : null}
          </div>
          <h1 className="mt-2 break-words text-2xl font-semibold tracking-tight md:text-3xl">
            <bdi dir="ltr">{project.owner}/{project.name}</bdi>
          </h1>
          <p dir="auto" style={{ textAlign: locale === "fa" ? "right" : "left" }} className="mt-1.5 max-w-3xl text-sm leading-6 text-[var(--muted)]">{project.description || "—"}</p>
          <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-[var(--muted)]">
            <span className="inline-flex items-center gap-1"><Star size={14} />{formatNumber(project.stars, locale)} {t(locale, "stars")}</span>
            <span className="inline-flex items-center gap-1"><GitFork size={14} />{formatNumber(project.forks, locale)} {t(locale, "forks")}</span>
            {project.starsGained ? <span className="chip chip-accent">+{formatNumber(project.starsGained, locale)} {t(locale, "starsToday")}</span> : null}
            {project.language ? <span className="chip">{project.language}</span> : null}
            {project.summaryGeneratedAt ? <span className="inline-flex items-center gap-1"><CalendarDays size={14} />{formatDate(project.summaryGeneratedAt, locale)}</span> : null}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <SaveButton projectId={project.id} initial={project.saved} locale={locale} labeled />
          <FeedbackButtons projectId={project.id} initial={project.feedback} locale={locale} />
          {!hasSummary ? (
            <Button variant="primary" size="sm" onClick={requestSummary} disabled={retrying}>
              {retrying ? <Loader2 size={14} className="animate-spin" /> : <Sparkles size={14} />}
              {t(locale, "generateSummary")}
            </Button>
          ) : null}
          <Link href={`/chat/${project.id}`} className={buttonClass({ variant: hasSummary ? "primary" : "secondary", size: "sm" })}>
            <MessageSquare size={14} />
            {t(locale, "chatTitle")}
          </Link>
          <a href={project.htmlUrl} target="_blank" rel="noreferrer" className={buttonClass({ size: "sm" })}>
            <ExternalLink size={14} />
            {t(locale, "openGitHub")}
          </a>
        </div>
      </header>

      {project.topics.length ? (
        <div className="mt-4 flex flex-wrap gap-1.5">
          {project.topics.slice(0, 10).map((topic) => <span key={topic} dir="ltr" className="chip">{topic}</span>)}
          {project.topics.length > 10 ? <span className="chip">+{project.topics.length - 10}</span> : null}
        </div>
      ) : null}

      {hasSummary && project.summaryStatus === "blocked" ? (
        <div className="mt-5 flex flex-col gap-3 rounded-2xl border border-[color-mix(in_srgb,var(--warning)_28%,var(--border))] bg-[var(--warning-soft)] p-4 text-sm text-[var(--warning)] sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-2">
            <AlertTriangle size={17} className="mt-0.5 shrink-0" />
            <div>
              <div className="font-semibold">{t(locale, "summaryBlocked")}</div>
              <p className="mt-0.5 text-xs opacity-90">{project.summaryError || t(locale, "settingsProviderBlocked")}</p>
            </div>
          </div>
          <Link href="/settings" className={buttonClass({ size: "sm" })}>{t(locale, "settings")}</Link>
        </div>
      ) : null}

      {hasSummary && project.summaryStatus === "failed" ? (
        <div className="mt-5 flex flex-col gap-3 rounded-2xl border border-[color-mix(in_srgb,var(--danger)_25%,var(--border))] bg-[var(--danger-soft)] p-4 text-sm text-[var(--danger)] sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-2">
            <AlertTriangle size={17} className="mt-0.5 shrink-0" />
            <div>
              <div className="font-semibold">{t(locale, "summaryFailed")}</div>
              <p className="mt-0.5 text-xs opacity-90">{project.summaryError || t(locale, "errorGeneric")}</p>
            </div>
          </div>
          <Button size="sm" onClick={requestSummary} disabled={retrying}>
            {retrying ? <Loader2 size={15} className="animate-spin" /> : <RefreshCw size={15} />}
            {t(locale, "tryAgain")}
          </Button>
        </div>
      ) : null}
      {summaryNotice ? <div className="notice notice-success mt-4" role="status">{summaryNotice}</div> : null}
      {retryError ? <p className="mt-2 text-xs text-[var(--danger)]">{retryError}</p> : null}

      <div className="mt-6 grid gap-5 lg:grid-cols-[minmax(0,1fr)_300px]">
        <div>
          {hasSummary ? (
            <div className="summary-grid">
              {sectionKeys.map((key) => {
                const value = project.summarySections?.[key];
                if (!value) return null;
                const text = value[locale] || value.en;
                return (
                  <section key={key} className="card p-4 md:p-5">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-[10px] text-[var(--muted)]">{String(sectionKeys.indexOf(key) + 1).padStart(2, "0")}</span>
                    <h2 className="text-[13px] font-semibold">{t(locale, sectionLabelKeys[key])}</h2>
                    </div>
                    <div
                      className="prose-summary mt-3"
                      lang={locale}
                      dir={direction(locale)}
                    >
                      {text.split(/\n+/).filter(Boolean).map((paragraph, index) => (
                        <p key={index} className={index ? "mt-2.5" : undefined}>{paragraph}</p>
                      ))}
                    </div>
                  </section>
                );
              })}
            </div>
          ) : (
            <SummaryEmptyState
              locale={locale}
              setupReason={setupReason}
              requesting={retrying}
              onGenerate={requestSummary}
            />
          )}

          {hasSummary ? (
            <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--muted)]">
              <span>
                {t(locale, "generatedBy")} <span className="mono">{project.summaryModel ?? "—"}</span>
                {project.summaryGeneratedAt ? ` · ${formatDate(project.summaryGeneratedAt, locale)}` : ""}
              </span>
              {project.summaryOutdated ? (
                <Button variant="ghost" size="sm" onClick={requestSummary} disabled={retrying}>
                  {retrying ? <Loader2 size={14} className="animate-spin" /> : <RefreshCw size={14} />}
                  {t(locale, "updateSummary")}
                </Button>
              ) : null}
            </div>
          ) : null}
        </div>

        <aside className="space-y-4">
          {score !== null ? (
            <div className="surface p-4">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-semibold">{t(locale, "whyRecommended")}</h2>
                <span className="match-pill">{formatNumber(score, locale)}%</span>
              </div>
              <div className="mt-3 space-y-2">
                {reasons.slice(0, 3).map((reason) => <p key={reason} className="text-[11px] leading-5 text-[var(--muted)]">{reason}</p>)}
              </div>
              {project.recommendationReason?.matches.length ? (
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {project.recommendationReason.matches.map((match) => <span key={match} className="chip" dir="auto">{match}</span>)}
                </div>
              ) : null}
              <p className="mt-3 border-t border-[var(--border)] pt-2 text-[10px] leading-5 text-[var(--muted)]">{t(locale, "personalizationNote")}</p>
            </div>
          ) : null}

          <div className="surface p-4">
            <h2 className="text-sm font-semibold">{t(locale, "stats")}</h2>
            <dl className="mt-3 space-y-2.5 text-xs">
              <Row label={t(locale, "stars")} value={formatNumber(project.stars, locale)} />
              <Row label={t(locale, "forks")} value={formatNumber(project.forks, locale)} />
              <Row label={t(locale, "language")} value={project.language ?? "—"} />
              <Row label={t(locale, "lastUpdated")} value={formatDate(project.pushedAt, locale)} />
              <Row label={t(locale, "discovered")} value={formatDate(project.discoveredAt, locale)} />
              <Row label={t(locale, "source")} value={project.sources.map((source) => source === "manual" ? t(locale, "manualProject") : source === "explore" ? t(locale, "exploreSource") : source === "search" ? t(locale, "searchSource") : t(locale, "trendingSource")).join(", ")} />
            </dl>
          </div>

          <div className="surface p-4">
            <h2 className="text-sm font-semibold">{t(locale, "evidence")}</h2>
            <p className="mt-1 text-xs leading-5 text-[var(--muted)]">{t(locale, "readmeBased")} · {t(locale, "sourceReadme")}, GitHub metadata</p>
            <div className="mt-3 space-y-2">
              <a href={project.htmlUrl} target="_blank" rel="noreferrer" className="flex items-center gap-2 text-xs font-semibold text-[var(--accent)]">
                <Code2Icon />
                {t(locale, "sourceRepo")}
                <ExternalLink size={12} />
              </a>
              <a href={`${project.htmlUrl}#readme`} target="_blank" rel="noreferrer" className="flex items-center gap-2 text-xs font-semibold text-[var(--accent)]">
                <BookOpen size={14} />
                {t(locale, "sourceReadme")}
                <ExternalLink size={12} />
              </a>
            </div>
          </div>

          <div className="surface p-4 text-xs leading-6 text-[var(--muted)]">
            <p className="font-semibold text-[var(--text)]">{t(locale, "reviewHint")}</p>
          </div>
        </aside>
      </div>
    </div>
  );
}

function SummaryEmptyState({
  locale,
  setupReason,
  requesting,
  onGenerate,
}: {
  locale: Locale;
  setupReason: SetupReason | null;
  requesting: boolean;
  onGenerate: () => void;
}) {
  return (
    <section className="surface p-5 md:p-6">
      <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--accent-soft)] text-[var(--accent)]">
        <Sparkles size={18} />
      </span>
      <h2 className="mt-3 text-base font-semibold">{t(locale, "summaryEmptyTitle")}</h2>
      <p className="mt-1 max-w-2xl text-sm leading-6 text-[var(--muted)]">{t(locale, "summaryEmptyBody")}</p>
      <div className="mt-4 flex flex-wrap items-center gap-2">
        <Button variant="primary" size="sm" onClick={onGenerate} disabled={requesting}>
          {requesting ? <Loader2 size={14} className="animate-spin" /> : <Sparkles size={14} />}
          {t(locale, "generateSummary")}
        </Button>
        <Link href="/settings" className={buttonClass({ variant: "ghost", size: "sm" })}>{t(locale, "settings")}</Link>
      </div>
      {setupReason ? (
        <div className="mt-4 flex flex-col gap-2 rounded-xl border border-[color-mix(in_srgb,var(--warning)_28%,var(--border))] bg-[var(--warning-soft)] p-3 text-xs text-[var(--warning)] sm:flex-row sm:items-center sm:justify-between">
          <p className="leading-5">{t(locale, setupMessageKeys[setupReason])}</p>
          <Link href="/settings" className={buttonClass({ size: "sm" })}>{t(locale, "openSettings")}</Link>
        </div>
      ) : null}
    </section>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <dt className="text-[var(--muted)]">{label}</dt>
      <dd className="font-medium">{value}</dd>
    </div>
  );
}

function Code2Icon() {
  return <span className="mono text-[var(--accent)]">{"</>"}</span>;
}
