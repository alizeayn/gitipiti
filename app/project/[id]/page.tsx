import { notFound } from "next/navigation";
import { getSessionFromCookies } from "@/lib/auth";
import { getProject, getPublicProjectPreview } from "@/lib/projects";
import { getLocale } from "@/lib/server-locale";
import { ProjectDetail } from "@/components/project-detail";
import { PublicProjectPreviewDetail } from "@/components/public-project-preview-detail";

export const dynamic = "force-dynamic";

export default async function ProjectPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const [authed, locale] = await Promise.all([getSessionFromCookies(), getLocale()]);
  if (!authed) {
    const preview = await getPublicProjectPreview(id);
    if (!preview) notFound();
    return <PublicProjectPreviewDetail project={preview} locale={locale} />;
  }
  const project = await getProject(id);
  if (!project) notFound();
  return <ProjectDetail initialProject={project} locale={locale} />;
}
