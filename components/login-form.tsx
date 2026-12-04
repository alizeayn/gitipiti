"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, GitBranch, Loader2, LockKeyhole } from "lucide-react";
import type { Locale } from "@/lib/types";
import { t } from "@/lib/i18n";

export function LoginForm({ locale, returnTo = "/" }: { locale: Locale; returnTo?: string }) {
  const router = useRouter();
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const response = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password }),
      });
      if (!response.ok) {
        setError(t(locale, "wrongPassword"));
        return;
      }
      router.replace(returnTo);
      router.refresh();
    } catch {
      setError(t(locale, "errorGeneric"));
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="container-page flex min-h-[calc(100vh-8rem)] items-center justify-center py-10">
      <div className="w-full max-w-sm">
        <div className="mb-5 flex items-center gap-3">
          <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[var(--accent)] text-white shadow-sm">
            <GitBranch size={21} strokeWidth={2.4} />
          </span>
          <div>
            <div className="text-lg font-semibold tracking-tight">Gitipiti</div>
            <div className="text-xs text-[var(--muted)]">{t(locale, "loginFooter")}</div>
          </div>
        </div>

        <form onSubmit={submit} className="surface p-5 md:p-6">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--accent-soft)] text-[var(--accent)]">
            <LockKeyhole size={18} />
          </div>
          <h1 className="mt-3 text-xl font-semibold tracking-tight">{t(locale, "loginTitle")}</h1>
          <p className="mt-1 text-sm leading-6 text-[var(--muted)]">{t(locale, "loginSubtitle")}</p>

          <label className="label mt-5" htmlFor="password">{t(locale, "password")}</label>
          <input
            id="password"
            type="password"
            className="input"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            autoComplete="current-password"
            autoFocus
            required
          />

          {error ? <p className="mt-2 text-xs text-[var(--danger)]">{error}</p> : null}

          <button type="submit" className="btn btn-primary mt-4 w-full" disabled={loading || !password}>
            {loading ? <Loader2 size={16} className="animate-spin" /> : <ArrowRight size={16} className="arrow-ne" />}
            {loading ? t(locale, "signingIn") : t(locale, "signIn")}
          </button>
        </form>

        <p className="mt-4 text-center text-[11px] leading-5 text-[var(--muted)]">{t(locale, "demoNote")}</p>
      </div>
    </div>
  );
}
