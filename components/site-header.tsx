"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { GitBranch, MessageSquare, Settings2, Sparkles } from "lucide-react";
import type { Locale } from "@/lib/types";
import { t } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { ThemeToggle } from "@/components/theme-toggle";
import { LocaleToggle } from "@/components/locale-toggle";
import { LogoutButton } from "@/components/logout-button";

function activeSection(pathname: string | null): "discover" | "chat" | "settings" | null {
  if (!pathname) return null;
  if (pathname.startsWith("/chat")) return "chat";
  if (pathname.startsWith("/settings")) return "settings";
  if (pathname === "/" || pathname.startsWith("/project")) return "discover";
  return null;
}

export function SiteHeader({ locale, authed }: { locale: Locale; authed: boolean }) {
  const pathname = usePathname();
  const section = activeSection(pathname);
  return (
    <header className="sticky top-0 z-40 border-b border-[var(--border)] bg-[color-mix(in_srgb,var(--bg)_86%,transparent)] backdrop-blur-xl">
      <div className="mx-auto flex h-16 max-w-7xl items-center gap-3 px-4 md:px-6">
        <Link href={authed ? "/" : "/login"} className="group flex items-center gap-2.5">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--accent)] text-white shadow-sm">
            <GitBranch size={18} strokeWidth={2.4} />
          </span>
          <span className="leading-tight">
            <span className="block text-[15px] font-semibold tracking-tight">Gitipiti</span>
            <span className="hidden text-[11px] text-[var(--muted)] sm:block">{t(locale, "tagline")}</span>
          </span>
        </Link>

        {authed ? (
          <nav className="desktop-nav ms-4 hidden items-center gap-1 md:flex" aria-label="Primary">
            <Link href="/" className={cn("nav-link", section === "discover" && "nav-link-active")} aria-current={section === "discover" ? "page" : undefined}>
              <Sparkles size={15} />
              {t(locale, "today")}
            </Link>
            <Link href="/chat" className={cn("nav-link", section === "chat" && "nav-link-active")} aria-current={section === "chat" ? "page" : undefined}>
              <MessageSquare size={15} />
              {t(locale, "chat")}
            </Link>
            <Link href="/settings" className={cn("nav-link", section === "settings" && "nav-link-active")} aria-current={section === "settings" ? "page" : undefined}>
              <Settings2 size={15} />
              {t(locale, "settings")}
            </Link>
          </nav>
        ) : null}

        <div className="ms-auto flex items-center gap-1.5">
          <LocaleToggle locale={locale} />
          <ThemeToggle label={t(locale, "themeToggle")} />
          {authed ? <LogoutButton label={t(locale, "logout")} /> : null}
        </div>
      </div>
    </header>
  );
}
