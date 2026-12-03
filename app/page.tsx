import { getSessionFromCookies } from "@/lib/auth";
import { listProjectPage, listPublicProjectPreviewPage } from "@/lib/projects";
import { getLatestDiscoveryRun } from "@/lib/discovery";
import { getLocale } from "@/lib/server-locale";
import { Dashboard } from "@/components/dashboard";
import { PublicExplore } from "@/components/public-explore";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const [authed, locale] = await Promise.all([getSessionFromCookies(), getLocale()]);
  if (!authed) {
    const page = await listPublicProjectPreviewPage({ limit: 24, sort: "recent" });
    return <PublicExplore initialPage={page} locale={locale} />;
  }
  const [page, latestRun] = await Promise.all([
    listProjectPage({ limit: 24, sort: "recent" }),
    getLatestDiscoveryRun(),
  ]);
  return (
    <Dashboard
      initialProjects={page.projects}
      initialCursor={page.nextCursor}
      initialTotal={page.total ?? page.projects.length}
      initialRun={latestRun}
      locale={locale}
    />
  );
}
