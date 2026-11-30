"use client";

import { useState, useTransition } from "react";
import { ThumbsDown, ThumbsUp } from "lucide-react";
import type { Locale } from "@/lib/types";
import { t } from "@/lib/i18n";
import { cn } from "@/lib/utils";

export function FeedbackButtons({
  projectId,
  initial,
  locale,
  compact = false,
  onChanged,
}: {
  projectId: string;
  initial: "like" | "dislike" | null;
  locale: Locale;
  compact?: boolean;
  onChanged?: (value: "like" | "dislike" | null) => void;
}) {
  const [value, setValue] = useState(initial);
  const [error, setError] = useState(false);
  const [pending, startTransition] = useTransition();

  function vote(next: "like" | "dislike") {
    const previous = value;
    const nextValue = previous === next ? null : next;
    setValue(nextValue);
    setError(false);
    startTransition(async () => {
      try {
        const response = await fetch(`/api/projects/${projectId}/feedback`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ value: nextValue }),
        });
        if (!response.ok) throw new Error("feedback failed");
        onChanged?.(nextValue);
      } catch {
        setValue(previous);
        setError(true);
      }
    });
  }

  return (
    <div className={cn("flex items-center gap-1.5", compact ? "text-[11px]" : "text-xs")}>
      <button
        type="button"
        className={cn("feedback-btn", value === "like" && "feedback-btn-active")}
        onClick={() => vote("like")}
        disabled={pending}
        aria-pressed={value === "like"}
        aria-label={t(locale, "like")}
        title={t(locale, "like")}
      >
        <ThumbsUp size={compact ? 13 : 14} />
        {!compact ? <span>{t(locale, "like")}</span> : null}
      </button>
      <button
        type="button"
        className={cn("feedback-btn", value === "dislike" && "feedback-btn-muted")}
        onClick={() => vote("dislike")}
        disabled={pending}
        aria-pressed={value === "dislike"}
        aria-label={t(locale, "dislike")}
        title={t(locale, "dislike")}
      >
        <ThumbsDown size={compact ? 13 : 14} />
        {!compact ? <span>{t(locale, "dislike")}</span> : null}
      </button>
      {error ? <span className="text-[11px] text-[var(--danger)]">!</span> : null}
    </div>
  );
}
