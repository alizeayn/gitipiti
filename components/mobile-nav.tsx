"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { MessageSquare, Settings2, Sparkles } from "lucide-react";
import type { Locale } from "@/lib/types";
import { t } from "@/lib/i18n";
import { cn } from "@/lib/utils";

export function MobileNav({ locale }: { locale: Locale }) {
  const pathname = usePathname();
  const items = [
    { href: "/", label: t(locale, "today"), icon: Sparkles, active: pathname === "/" || pathname?.startsWith("/project") },
    { href: "/chat", label: t(locale, "chat"), icon: MessageSquare, active: pathname?.startsWith("/chat") },
    { href: "/settings", label: t(locale, "settings"), icon: Settings2, active: pathname?.startsWith("/settings") },
  ];
  return (
    <nav style={{ backgroundColor: "var(--surface)" }} className="fixed inset-x-0 bottom-0 z-50 border-t border-[var(--border)] bg-[var(--surface)] px-4 pb-[max(0.5rem,env(safe-area-inset-bottom))] pt-2 shadow-[0_-8px_30px_-20px_rgba(0,0,0,0.4)] backdrop-blur-xl md:hidden">
      <div className="mx-auto grid max-w-sm grid-cols-3 gap-1">
        {items.map((item) => {
          const Icon = item.icon;
          return (
            <Link key={item.href} href={item.href} className={cn("mobile-tab", item.active && "mobile-tab-active")} aria-current={item.active ? "page" : undefined}>
              <Icon size={19} />
              <span>{item.label}</span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
