"use client";

import { useRouter } from "next/navigation";
import { Languages } from "lucide-react";
import type { Locale } from "@/lib/types";
import { t } from "@/lib/i18n";

export function LocaleToggle({ locale }: { locale: Locale }) {
  const router = useRouter();
  const next: Locale = locale === "fa" ? "en" : "fa";

  function switchLocale() {
    document.cookie = `gitipiti_locale=${next}; path=/; max-age=${60 * 60 * 24 * 365}; samesite=lax`;
    router.refresh();
  }

  return (
    <button type="button" className="locale-btn" onClick={switchLocale} aria-label={t(locale, "languageToggle")}>
      <Languages size={15} />
      <span>{t(locale, "languageToggle")}</span>
    </button>
  );
}
