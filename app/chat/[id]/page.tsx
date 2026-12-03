import { notFound, redirect } from "next/navigation";
import { getSessionFromCookies } from "@/lib/auth";
import { getChatMessages, getOrCreateThread, listChatProjects } from "@/lib/chat";
import { getProject } from "@/lib/projects";
import { getWorkspace } from "@/lib/workspace";
import { getLocale } from "@/lib/server-locale";
import { ChatConversation } from "@/components/chat-conversation";

export const dynamic = "force-dynamic";

export default async function ChatPage({ params }: { params: Promise<{ id: string }> }) {
  if (!(await getSessionFromCookies())) redirect("/login");
  const { id } = await params;
  const project = await getProject(id);
  if (!project) notFound();
  const [projects, thread, workspace, locale] = await Promise.all([
    listChatProjects(),
    getOrCreateThread(project.id),
    getWorkspace(project.id),
    getLocale(),
  ]);
  const messages = await getChatMessages(thread.id);
  const ready = workspace?.status === "ready" && (workspace.context_version ?? 0) >= 4 && Boolean(workspace.path);
  const status = ready
    ? "ready"
    : workspace?.status === "failed"
      ? "failed"
      : workspace?.status === "queued" || workspace?.status === "preparing"
        ? workspace.status
        : "missing";
  return (
    <ChatConversation
      project={project}
      projects={projects}
      initialMessages={messages}
      initialWorkspace={{
        status,
        error: workspace?.error ?? null,
        activityStatus: workspace?.activity_status ?? "missing",
        lastCheckedAt: workspace?.last_checked_at ?? null,
        prepareDurationMs: workspace?.prepare_duration_ms ?? null,
      }}
      locale={locale}
    />
  );
}
