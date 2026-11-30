import { notFound, redirect } from "next/navigation";
import { getSessionFromCookies } from "@/lib/auth";
import { getProject } from "@/lib/projects";
import { getLocale } from "@/lib/server-locale";
import { ProjectDetail } from "@/components/project-detail";

export const dynamic = "force-dynamic";

export default async function ProjectPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  if (!(await getSessionFromCookies())) redirect("/login");
  const { id } = await params;
  const [project, locale] = await Promise.all([getProject(id), getLocale()]);
  if (!project) notFound();
  return <ProjectDetail initialProject={project} locale={locale} />;
}
