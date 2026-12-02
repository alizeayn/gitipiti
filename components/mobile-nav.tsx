"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Bookmark, Compass, MessageSquare, Settings2 } from "lucide-react";
import type { Locale } from "@/lib/types";
import { t } from "@/lib/i18n";
import { cn } from "@/lib/utils";

export function MobileNav({ locale }: { locale: Locale }) {
  const pathname = usePathname();
  const items = [
    { href: "/", label: t(locale, "today"), icon: Compass, active: pathname === "/" || pathname?.startsWith("/project") },
    { href: "/saved", label: t(locale, "savedNav"), icon: Bookmark, active: pathname?.startsWith("/saved") },
    { href: "/chat", label: t(locale, "chat"), icon: MessageSquare, active: pathname?.startsWith("/chat") },
    { href: "/settings", label: t(locale, "settings"), icon: Settings2, active: pathname?.startsWith("/settings") },
  ];
  return (
    <nav className="bottom-dock-wrap" aria-label="Primary">
      <div className="bottom-dock">
        {items.map((item) => {
          const Icon = item.icon;
          return (
            <Link key={item.href} href={item.href} className={cn("bottom-dock-item", item.active && "bottom-dock-item-active")} aria-label={item.label} aria-current={item.active ? "page" : undefined} title={item.label}>
              <Icon size={19} strokeWidth={1.8} />
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
