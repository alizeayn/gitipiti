import type { Locale } from "./types";

/** Detect the dominant script of a message. */
export function detectLanguage(text: string, fallback: Locale = "en"): Locale {
  const persian = (text.match(/[\u0600-\u06FF]/g) ?? []).length;
  const latin = (text.match(/[A-Za-z]/g) ?? []).length;
  if (persian === 0 && latin === 0) return fallback;
  return persian >= latin ? "fa" : "en";
}
