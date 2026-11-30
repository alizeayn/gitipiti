import { requirePageAuth } from "@/lib/auth";
import { getLlmSettingsView } from "@/lib/settings";
import { getLocale } from "@/lib/server-locale";
import { SettingsForm } from "@/components/settings-form";

export default async function SettingsPage() {
  await requirePageAuth();
  const [settings, locale] = await Promise.all([getLlmSettingsView(), getLocale()]);
  return <SettingsForm initialSettings={settings} locale={locale} />;
}
