"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Check, ChevronDown, Search } from "lucide-react";
import type { ChatProject } from "@/lib/chat";
import type { Locale } from "@/lib/types";
import { formatDate } from "@/lib/utils";
import { t } from "@/lib/i18n";

export function ProjectSwitcher({
  projects,
  selectedId,
  locale,
}: {
  projects: ChatProject[];
  selectedId?: string;
  locale: Locale;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const rootRef = useRef<HTMLDivElement>(null);
  const selected = projects.find((project) => project.id === selectedId);
  const filtered = projects.filter((project) => {
    const needle = query.trim().toLowerCase();
    if (!needle) return true;
    return project.fullName.toLowerCase().includes(needle) || (project.language ?? "").toLowerCase().includes(needle);
  });

  useEffect(() => {
    function onPointerDown(event: MouseEvent) {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) setOpen(false);
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") setOpen(false);
    }
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, []);

  function select(project: ChatProject) {
    setOpen(false);
    setQuery("");
    router.push(`/chat/${project.id}`);
  }

  return (
    <div ref={rootRef} className="relative min-w-0">
      <button
        type="button"
        className="flex max-w-[min(70vw,20rem)] items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-start text-[13px] font-semibold shadow-sm hover:border-[var(--border-strong)]"
        onClick={() => setOpen((value) => !value)}
        aria-haspopup="listbox"
        aria-expanded={open}
      >
        <span className="min-w-0 truncate">
          {selected ? <bdi dir="ltr">{selected.fullName}</bdi> : t(locale, "chatSelectRepository")}
        </span>
        <ChevronDown size={14} className={`shrink-0 text-[var(--muted)] transition-transform ${open ? "rotate-180" : ""}`} />
      </button>

      {open ? (
        <div className="absolute start-0 top-full z-50 mt-2 w-[min(24rem,calc(100vw-2rem))] overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--surface)] shadow-xl">
          <div className="relative border-b border-[var(--border)] p-2">
            <Search size={14} className="pointer-events-none absolute inset-y-0 start-4 my-auto text-[var(--muted)]" />
            <input
              autoFocus
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              className="input h-9 ps-9 text-xs"
              placeholder={t(locale, "chatSearchRepository")}
              aria-label={t(locale, "chatSearchRepository")}
            />
          </div>
          <div className="max-h-[min(60vh,22rem)] overflow-y-auto p-1.5">
            {filtered.length ? filtered.map((project) => (
              <button
                key={project.id}
                type="button"
                className="flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-start hover:bg-[var(--surface-2)]"
                onClick={() => select(project)}
                role="option"
                aria-selected={project.id === selectedId}
              >
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[var(--surface-2)] text-[10px] font-bold text-[var(--accent)]">
                  {project.owner.slice(0, 1).toUpperCase()}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[12.5px] font-semibold" dir="ltr">{project.fullName}</span>
                  <span className="mt-0.5 block text-[10.5px] text-[var(--muted)]">
                    {project.language ?? "—"}
                    {project.lastMessageAt ? ` · ${formatDate(project.lastMessageAt, locale)}` : ""}
                  </span>
                </span>
                {project.id === selectedId ? <Check size={14} className="shrink-0 text-[var(--accent)]" /> : null}
              </button>
            )) : (
              <p className="px-3 py-6 text-center text-xs text-[var(--muted)]">{t(locale, "chatNoPreparedProjects")}</p>
            )}
          </div>
        </div>
      ) : null}
    </div>
  );
}
