import type { Metadata } from "next";
import "@fontsource-variable/inter";
import "./fonts.css";
import "./globals.css";
import { existsSync } from "node:fs";
import path from "node:path";
import { getSessionFromCookies } from "@/lib/auth";
import { direction, t } from "@/lib/i18n";
import { getLocale, getTheme } from "@/lib/server-locale";
import { SiteHeader } from "@/components/site-header";
import { MobileNav } from "@/components/mobile-nav";
import { AppChrome } from "@/components/app-chrome";

export const metadata: Metadata = {
  title: "Gitipiti — GitHub intelligence",
  description: "A personal GitHub discovery and contribution workbench.",
};

const persianFontDir = path.join(process.cwd(), "public", "fonts", "persian");
const hasPersianFonts = existsSync(path.join(persianFontDir, "persian-regular.woff"));

const themeScript = `
(function(){
  try {
    var stored = localStorage.getItem('gitipiti-theme');
    var server = document.documentElement.getAttribute('data-theme');
    var theme = stored === 'light' || stored === 'dark'
      ? stored
      : (server === 'light' || server === 'dark' ? server : (window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'));
    document.documentElement.dataset.theme = theme;
  } catch (_) {}
})();
`;

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const [locale, theme, authed] = await Promise.all([
    getLocale(),
    getTheme(),
    getSessionFromCookies(),
  ]);
  const initialTheme = theme === "light" || theme === "dark" ? theme : undefined;

  return (
    <html
      lang={locale}
      dir={direction(locale)}
      data-theme={initialTheme}
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
        {locale === "fa" && hasPersianFonts ? (
          <>
            <link rel="preload" href="/fonts/persian/persian-regular.woff" as="font" type="font/woff" crossOrigin="anonymous" />
            <link rel="preload" href="/fonts/persian/persian-semibold.woff" as="font" type="font/woff" crossOrigin="anonymous" />
            <link rel="preload" href="/fonts/persian/persian-bold.woff" as="font" type="font/woff" crossOrigin="anonymous" />
          </>
        ) : null}
      </head>
      <body>
        <AppChrome
          header={<SiteHeader locale={locale} authed={authed} />}
          footer={
            <footer className="mx-auto max-w-7xl px-4 pb-10 text-center text-xs text-[var(--muted)] md:px-6">
              {t(locale, "demoNote")}
            </footer>
          }
          mobileNav={authed ? <MobileNav locale={locale} /> : null}
        >
          {children}
        </AppChrome>
      </body>
    </html>
  );
}
