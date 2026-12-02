"use client";

import { useEffect, useRef, useState } from "react";
import { SlidersHorizontal } from "lucide-react";
import type { Locale } from "@/lib/types";
import type { InterestProfile } from "@/lib/recommendations";
import { t } from "@/lib/i18n";

export function TasteMenu({ profile, locale }: { profile: InterestProfile; locale: Locale }) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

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

  return (
    <div ref={rootRef} className="relative">
      <button type="button" className="taste-trigger" onClick={() => setOpen((value) => !value)} aria-expanded={open} aria-haspopup="dialog">
        <SlidersHorizontal size={13} />
        {t(locale, "tasteTitle")}
        {profile.feedbackCount ? <span className="text-[var(--muted)]">· {profile.feedbackCount}</span> : null}
      </button>
      {open ? (
        <div className="taste-popover" role="dialog" aria-label={t(locale, "tasteTitle")}>
          <div className="text-xs font-semibold">{t(locale, "tasteTitle")}</div>
          <p className="mt-1 text-[11px] leading-5 text-[var(--muted)]">{profile.feedbackCount ? t(locale, "tasteLearning") : t(locale, "tasteEmpty")}</p>
          {profile.topSignals.length ? (
            <div className="mt-2 flex flex-wrap gap-1.5">
              {profile.topSignals.slice(0, 8).map((signal) => <span key={signal.key} className="chip" dir="auto">{signal.label}</span>)}
            </div>
          ) : null}
          <p className="mt-3 border-t border-[var(--border)] pt-2 text-[10px] leading-5 text-[var(--muted)]">{t(locale, "tasteExploration")}</p>
        </div>
      ) : null}
    </div>
  );
}
