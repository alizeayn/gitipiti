"use client";

import { useEffect, useState } from "react";
import type { Locale } from "@/lib/types";
import { formatDate, formatRelativeTime } from "@/lib/utils";
import { t } from "@/lib/i18n";

export function RelativeTime({ value, locale }: { value: string | null | undefined; locale: Locale }) {
  const [label, setLabel] = useState(() => formatDate(value, locale));

  useEffect(() => {
    setLabel(formatRelativeTime(value, locale));
    if (!value) return;
    const timer = window.setInterval(() => setLabel(formatRelativeTime(value, locale)), 60_000);
    return () => window.clearInterval(timer);
  }, [value, locale]);

  return <span suppressHydrationWarning>{label}</span>;
}

export function NewBadge({ value, locale }: { value: string | null | undefined; locale: Locale }) {
  const [isNew, setIsNew] = useState(false);
  useEffect(() => {
    setIsNew(Boolean(value && Date.now() - new Date(value).getTime() < 30 * 86_400_000));
  }, [value]);
  if (!isNew) return null;
  return <span className="project-source project-source-new">{t(locale, "newest")}</span>;
}
