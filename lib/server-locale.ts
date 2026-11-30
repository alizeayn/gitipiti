import { cookies } from "next/headers";
import { defaultLocale, isLocale } from "./i18n";
import type { Locale } from "./types";

export async function getLocale(): Promise<Locale> {
  const store = await cookies();
  const value = store.get("gitipiti_locale")?.value;
  return isLocale(value) ? value : defaultLocale;
}

export async function getTheme(): Promise<"light" | "dark" | "system"> {
  const store = await cookies();
  const value = store.get("gitipiti_theme")?.value;
  return value === "light" || value === "dark" ? value : "system";
}
