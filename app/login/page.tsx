import { redirect } from "next/navigation";
import { getSessionFromCookies } from "@/lib/auth";
import { getLocale } from "@/lib/server-locale";
import { LoginForm } from "@/components/login-form";
import { safeReturnPath } from "@/lib/return-path";

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string | string[] }>;
}) {
  const returnTo = safeReturnPath((await searchParams).next);
  if (await getSessionFromCookies()) redirect(returnTo);
  const locale = await getLocale();
  return <LoginForm locale={locale} returnTo={returnTo} />;
}
