import { redirect } from "next/navigation";
import { getSessionFromCookies } from "@/lib/auth";
import { listChatProjects } from "@/lib/chat";
import { getLocale } from "@/lib/server-locale";
import { ChatHome } from "@/components/chat-home";

export const dynamic = "force-dynamic";

export default async function ChatHomePage() {
  if (!(await getSessionFromCookies())) redirect("/login");
  const [projects, locale] = await Promise.all([listChatProjects(), getLocale()]);
  return <ChatHome projects={projects} locale={locale} />;
}
