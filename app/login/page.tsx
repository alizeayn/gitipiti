import { redirect } from "next/navigation";
import { getSessionFromCookies } from "@/lib/auth";
import { getLocale } from "@/lib/server-locale";
import { LoginForm } from "@/components/login-form";

export default async function LoginPage() {
  if (await getSessionFromCookies()) redirect("/");
  const locale = await getLocale();
  return <LoginForm locale={locale} />;
}
