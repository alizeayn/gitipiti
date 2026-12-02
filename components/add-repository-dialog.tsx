"use client";

import { useEffect, useRef, useState } from "react";
import { Github, Loader2, Plus, X } from "lucide-react";
import type { Locale } from "@/lib/types";
import { t } from "@/lib/i18n";
import { Button } from "@/components/ui/button";

type ManualResult = {
  runId: string;
  status: string;
  fullName: string;
  existingProjectId: string | null;
};

export function AddRepositoryDialog({
  open,
  locale,
  onClose,
  onQueued,
}: {
  open: boolean;
  locale: Locale;
  onClose: () => void;
  onQueued: (result: ManualResult) => void;
}) {
  const [url, setUrl] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    const timer = window.setTimeout(() => inputRef.current?.focus(), 50);
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") onClose();
    }
    document.addEventListener("keydown", onKeyDown);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open, onClose]);

  if (!open) return null;

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!url.trim() || pending) return;
    setPending(true);
    setError(null);
    try {
      const response = await fetch("/api/projects/manual", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url }),
      });
      const data = (await response.json().catch(() => null)) as ManualResult & { error?: { message?: string } };
      if (!response.ok) throw new Error(data?.error?.message ?? "invalid");
      onQueued(data);
      setUrl("");
    } catch (submitError) {
      setError(submitError instanceof Error && submitError.message !== "invalid" ? submitError.message : t(locale, "repositoryInvalid"));
    } finally {
      setPending(false);
    }
  }

  return (
    <div
      className="modal-backdrop"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="add-repository-title"
        className="modal-card"
      >
        <button type="button" className="icon-btn absolute end-3 top-3" onClick={onClose} aria-label={t(locale, "repositoryClose")}>
          <X size={17} />
        </button>
        <div className="flex h-9 w-9 items-center justify-center rounded-[var(--radius-sm)] bg-[var(--surface-2)] text-[var(--text)]">
          <Github size={17} strokeWidth={1.8} />
        </div>
        <h2 id="add-repository-title" className="mt-3 text-base font-semibold tracking-tight">{t(locale, "addRepositoryTitle")}</h2>
        <p className="mt-1 text-xs leading-5 text-[var(--muted)]">{t(locale, "addRepositorySubtitle")}</p>
        <form className="mt-5" onSubmit={submit}>
          <label htmlFor="repository-url" className="label">{t(locale, "repositoryUrl")}</label>
          <div className="relative">
            <Github size={15} className="pointer-events-none absolute inset-y-0 start-3.5 my-auto text-[var(--muted)]" />
            <input
              ref={inputRef}
              id="repository-url"
              value={url}
              onChange={(event) => setUrl(event.target.value)}
              className="input ps-10"
              style={{ paddingInlineStart: "2.75rem" }}
              placeholder={t(locale, "repositoryUrlPlaceholder")}
              dir="ltr"
              autoComplete="off"
              spellCheck={false}
              disabled={pending}
            />
          </div>
          <p className="hint mt-2">{t(locale, "addRepositoryHint")}</p>
          {error ? <p className="mt-2 text-xs text-[var(--danger)]" role="alert">{error}</p> : null}
          <div className="mt-4 flex items-center justify-end gap-2">
            <Button variant="ghost" size="sm" onClick={onClose} disabled={pending}>{t(locale, "repositoryClose")}</Button>
            <Button type="submit" variant="primary" size="sm" disabled={pending || !url.trim()}>
              {pending ? <Loader2 size={13} className="animate-spin" /> : <Plus size={13} />}
              {pending ? t(locale, "addingRepository") : t(locale, "addRepositoryCta")}
            </Button>
          </div>
        </form>
      </section>
    </div>
  );
}
