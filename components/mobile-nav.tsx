import Link from "next/link";
import { MessageSquare, Settings2, Sparkles } from "lucide-react";
import type { Locale } from "@/lib/types";
import { t } from "@/lib/i18n";

export function MobileNav({ locale }: { locale: Locale }) {
  return (
    <nav style={{ backgroundColor: "var(--surface)" }} className="fixed inset-x-0 bottom-0 z-50 border-t border-[var(--border)] bg-[var(--surface)] px-4 shadow-[0_-8px_30px_-20px_rgba(0,0,0,0.4)] pb-[max(0.5rem,env(safe-area-inset-bottom))] pt-2 backdrop-blur-xl md:hidden">
      <div className="mx-auto grid max-w-sm grid-cols-3 gap-1">
        <Link href="/" className="mobile-tab">
          <Sparkles size={19} />
          <span>{t(locale, "today")}</span>
        </Link>
        <Link href="/chat" className="mobile-tab">
          <MessageSquare size={19} />
          <span>{t(locale, "chat")}</span>
        </Link>
        <Link href="/settings" className="mobile-tab">
          <Settings2 size={19} />
          <span>{t(locale, "settings")}</span>
        </Link>
      </div>
    </nav>
  );
}
