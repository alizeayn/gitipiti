import Link from "next/link";
import { ArrowUpRight, MessageSquare } from "lucide-react";
import type { ChatProject } from "@/lib/chat";
import type { Locale } from "@/lib/types";
import { formatDate, formatNumber } from "@/lib/utils";
import { t } from "@/lib/i18n";
import { ProjectSwitcher } from "@/components/project-switcher";

export function ChatHome({ projects, locale }: { projects: ChatProject[]; locale: Locale }) {
  return (
    <div className="container-page max-w-4xl py-6 md:py-10">
      <div className="flex flex-col gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight md:text-3xl">{t(locale, "chatHomeTitle")}</h1>
          <p className="mt-1 max-w-2xl text-sm leading-6 text-[var(--muted)]">{t(locale, "chatHomeSubtitle")}</p>
        </div>
        <ProjectSwitcher projects={projects} locale={locale} />
      </div>

      <section className="mt-8">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-xs font-semibold uppercase tracking-[0.12em] text-[var(--muted)]">{t(locale, "chatReadyProjects")}</h2>
          <span className="text-[11px] text-[var(--muted)]">{formatNumber(projects.length, locale)}</span>
        </div>
        {projects.length ? (
          <div className="mt-3 grid gap-2.5 sm:grid-cols-2">
            {projects.map((project) => (
              <Link key={project.id} href={`/chat/${project.id}`} className="card flex items-start gap-3 p-4 transition hover:border-[var(--border-strong)]">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--accent-soft)] text-[var(--accent)]">
                  <MessageSquare size={17} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[14px] font-semibold" dir="ltr">{project.fullName}</span>
                  <span className="mt-1 block text-[11px] text-[var(--muted)]">
                    {project.language ?? "—"}
                    {project.lastMessageAt ? ` · ${formatDate(project.lastMessageAt, locale)}` : ` · ${t(locale, "chatNoChats")}`}
                  </span>
                </span>
                <ArrowUpRight size={15} className="mt-1 shrink-0 text-[var(--muted)] arrow-ne" />
              </Link>
            ))}
          </div>
        ) : (
          <div className="surface mt-3 p-6 text-center">
            <p className="text-sm font-medium">{t(locale, "chatNoPreparedProjects")}</p>
            <p className="mt-1 text-xs leading-6 text-[var(--muted)]">{t(locale, "chatPreparingHint")}</p>
            <Link href="/" className="btn btn-primary mt-4">{t(locale, "today")}</Link>
          </div>
        )}
      </section>
    </div>
  );
}
