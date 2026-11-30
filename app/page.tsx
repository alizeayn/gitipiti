import { redirect } from "next/navigation";
import { getSessionFromCookies } from "@/lib/auth";
import { listProjects } from "@/lib/projects";
import { getLocale } from "@/lib/server-locale";
import { Dashboard } from "@/components/dashboard";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  if (!(await getSessionFromCookies())) redirect("/login");
  const [projects, locale] = await Promise.all([listProjects(), getLocale()]);
  return <Dashboard initialProjects={projects} locale={locale} />;
}
