"use client";

import { usePathname } from "next/navigation";

export function AppChrome({
  header,
  footer,
  mobileNav,
  children,
}: {
  header: React.ReactNode;
  footer: React.ReactNode;
  mobileNav: React.ReactNode;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const immersive = /^\/chat\/[^/]+/.test(pathname ?? "");
  if (immersive) {
    return <main className="h-[100dvh] min-h-0 overflow-hidden">{children}</main>;
  }
  return (
    <>
      {header}
      <main className="pb-24 md:pb-10">{children}</main>
      {footer}
      {mobileNav}
    </>
  );
}
