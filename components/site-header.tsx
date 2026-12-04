"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Bookmark, Compass, GitBranch, MessageSquare, Settings2 } from "lucide-react";
import type { Locale } from "@/lib/types";
import { t } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { buttonClass } from "@/components/ui/button";
import { ThemeToggle } from "@/components/theme-toggle";
import { LocaleToggle } from "@/components/locale-toggle";
import { LogoutButton } from "@/components/logout-button";

function activeSection(pathname: string | null): "discover" | "saved" | "chat" | "settings" | null {
  if (!pathname) return null;
  if (pathname.startsWith("/saved")) return "saved";
  if (pathname.startsWith("/chat")) return "chat";
  if (pathname.startsWith("/settings")) return "settings";
  if (pathname === "/" || pathname.startsWith("/project")) return "discover";
  return null;
}

export function SiteHeader({ locale, authed }: { locale: Locale; authed: boolean }) {
  const pathname = usePathname();
  const section = activeSection(pathname);
  return (
    <header className="sticky top-0 z-40">
      <div className="mx-auto flex h-14 max-w-7xl items-center gap-2 px-4 md:px-6">
        <Link href="/" className="group flex items-center gap-2" aria-label="Gitipiti">
          <span className="brand-mark flex items-center justify-center">
            <GitBranch size={16} strokeWidth={2.1} />
          </span>
          <span className="brand-name">Gitipiti</span>
        </Link>

        {authed ? (
          <nav className="ms-2 hidden items-center gap-0.5 md:flex" aria-label="Primary">
            <Link href="/" className={cn("nav-link", section === "discover" && "nav-link-active")} aria-current={section === "discover" ? "page" : undefined}>
              <Compass size={14} strokeWidth={1.8} />
              {t(locale, "today")}
            </Link>
            <Link href="/saved" className={cn("nav-link", section === "saved" && "nav-link-active")} aria-current={section === "saved" ? "page" : undefined}>
              <Bookmark size={14} strokeWidth={1.8} />
              {t(locale, "savedNav")}
            </Link>
            <Link href="/chat" className={cn("nav-link", section === "chat" && "nav-link-active")} aria-current={section === "chat" ? "page" : undefined}>
              <MessageSquare size={14} strokeWidth={1.8} />
              {t(locale, "chat")}
            </Link>
            <Link href="/settings" className={cn("nav-link", section === "settings" && "nav-link-active")} aria-current={section === "settings" ? "page" : undefined}>
              <Settings2 size={14} strokeWidth={1.8} />
              {t(locale, "settings")}
            </Link>
          </nav>
        ) : null}

        <div className="ms-auto flex items-center gap-0.5">
          {!authed ? <Link href={`/login?next=${encodeURIComponent(pathname && pathname !== "/login" ? pathname : "/")}`} className={buttonClass({ variant: "ghost", size: "sm" })}>{t(locale, "login")}</Link> : null}
          <LocaleToggle locale={locale} />
          <ThemeToggle label={t(locale, "themeToggle")} />
          {authed ? <LogoutButton label={t(locale, "logout")} /> : null}
        </div>
      </div>
    </header>
  );
}
