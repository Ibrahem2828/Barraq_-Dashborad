/**
 * Locale tags for Intl formatting.
 *
 * `ar-SY` on its own resolves to the `arab` numbering system, so
 * `(5).toLocaleString("ar-SY")` is "٥". The dashboard rendered its headline
 * metrics that way while the captions directly beneath them interpolated
 * plain JS numbers — Latin digits — so one card showed "٥" above
 * "5 مستخدم جديد هذا الأسبوع". A zero was worse: "٠" is a dot, so an empty
 * metric read as a full stop.
 *
 * `-u-nu-latn` keeps the Arabic locale (month names, grouping, percent and
 * currency placement, RTL-aware patterns) and pins the digits to Latin —
 * which is what Syria and the wider Levant write, what the student web and
 * the mobile app already render, and what the untranslated parts of this
 * dashboard were falling back to anyway.
 */
export const AR_LOCALE_TAG = "ar-SY-u-nu-latn";
export const EN_LOCALE_TAG = "en-US";

export function localeTagFor(locale: string): string {
  return locale === "en" ? EN_LOCALE_TAG : AR_LOCALE_TAG;
}

/** Format a number for the active locale (grouping and decimals, Latin digits). */
export function formatNumber(
  value: number,
  locale: string,
  options?: Intl.NumberFormatOptions
): string {
  return value.toLocaleString(localeTagFor(locale), options);
}

/**
 * Format a date/time for the active locale. Returns `null` for an unparseable
 * value so the caller can decide whether to keep the raw text or show a dash.
 */
export function formatDate(
  value: string | number | Date,
  locale: string,
  options: Intl.DateTimeFormatOptions = { dateStyle: "medium", timeStyle: "short" }
): string | null {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return date.toLocaleString(localeTagFor(locale), options);
}
