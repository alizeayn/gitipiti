import { redirect } from "next/navigation";
import { getSessionFromCookies } from "@/lib/auth";
import { listSavedProjects } from "@/lib/projects";
import { getLocale } from "@/lib/server-locale";
import { SavedView } from "@/components/saved-view";

export const dynamic = "force-dynamic";

export default async function SavedPage() {
  if (!(await getSessionFromCookies())) redirect("/login");
  const [projects, locale] = await Promise.all([listSavedProjects(), getLocale()]);
  return <SavedView initialProjects={projects} locale={locale} />;
}
