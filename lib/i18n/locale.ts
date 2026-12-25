import { getDictionary, type Dictionary } from "@/lib/i18n/dictionaries";
import type { Locale } from "@/types/api";

export function normalizeLocale(value: string | null | undefined): Locale {
  return value === "en" ? "en" : "ar";
}

/** Resolve the locale encoded in a dashboard pathname ("/en/users" -> "en"). */
export function localeFromPathname(pathname: string | null | undefined): Locale {
  return /^\/en(?:\/|$)/.test(pathname ?? "") ? "en" : "ar";
}

/**
 * Locale for non-React client modules (API-client fallbacks, error
 * boundaries). Prefers the middleware-maintained `baraq_locale` cookie, then
 * the document language, then the pathname; falls back to Arabic during SSR
 * and in unit tests where no DOM exists.
 */
export function currentLocale(): Locale {
  if (typeof document === "undefined") return "ar";
  const match = document.cookie.split("; ").find((item) => item.startsWith("baraq_locale="));
  if (match) return normalizeLocale(decodeURIComponent(match.slice("baraq_locale=".length)));
  if (document.documentElement?.lang) return normalizeLocale(document.documentElement.lang);
  return typeof window !== "undefined" ? localeFromPathname(window.location.pathname) : "ar";
}

/** Dictionary matching `currentLocale()` for non-React modules. */
export function currentDictionary(): Dictionary {
  return getDictionary(currentLocale());
}
