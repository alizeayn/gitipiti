"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Check, Globe2 } from "lucide-react";
import type { Locale } from "@/lib/types";
import { localeOptions, t } from "@/lib/i18n";

export function LocaleToggle({ locale }: { locale: Locale }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const current = localeOptions.find((option) => option.value === locale) ?? localeOptions[0];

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

  function select(next: Locale) {
    document.cookie = `gitipiti_locale=${next}; path=/; max-age=${60 * 60 * 24 * 365}; samesite=lax`;
    setOpen(false);
    router.refresh();
  }

  return (
    <div ref={rootRef} className="relative">
      <button type="button" className="locale-btn" onClick={() => setOpen((value) => !value)} aria-label={t(locale, "languageToggle")} aria-haspopup="menu" aria-expanded={open}>
        <Globe2 size={14} />
        <span>{current.short}</span>
      </button>
      {open ? (
        <div className="menu-popover end-0 top-full mt-1.5" role="menu">
          {localeOptions.map((option) => (
            <button key={option.value} type="button" className={`menu-option ${option.value === locale ? "menu-option-active" : ""}`} onClick={() => select(option.value)} role="menuitem">
              <span className="flex-1">{option.label}</span>
              {option.value === locale ? <Check size={14} /> : null}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
