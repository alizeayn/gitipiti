"use client";

import { useState, useTransition } from "react";
import { Bookmark } from "lucide-react";
import type { Locale } from "@/lib/types";
import { t } from "@/lib/i18n";
import { cn } from "@/lib/utils";

export function SaveButton({
  projectId,
  initial,
  locale,
  labeled = false,
  onChanged,
}: {
  projectId: string;
  initial: boolean;
  locale: Locale;
  labeled?: boolean;
  onChanged?: (saved: boolean) => void;
}) {
  const [saved, setSaved] = useState(initial);
  const [pending, startTransition] = useTransition();

  function toggle() {
    const next = !saved;
    setSaved(next);
    startTransition(async () => {
      try {
        const response = await fetch(`/api/projects/${projectId}/save`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ saved: next }),
        });
        if (!response.ok) throw new Error("save failed");
        onChanged?.(next);
      } catch {
        setSaved(!next);
      }
    });
  }

  if (labeled) {
    return (
      <button type="button" className={cn("btn btn-sm", saved && "bg-[var(--surface-2)]")} onClick={toggle} disabled={pending} aria-pressed={saved}>
        <Bookmark size={14} fill={saved ? "currentColor" : "none"} />
        {saved ? t(locale, "savedLabel") : t(locale, "saveLabel")}
      </button>
    );
  }

  return (
    <button
      type="button"
      className={cn("repo-open", saved && "text-[var(--text)]")}
      onClick={toggle}
      disabled={pending}
      aria-label={saved ? t(locale, "removeFromSaved") : t(locale, "saveForLater")}
      title={saved ? t(locale, "removeFromSaved") : t(locale, "saveForLater")}
      aria-pressed={saved}
    >
      <Bookmark size={14} fill={saved ? "currentColor" : "none"} />
    </button>
  );
}
