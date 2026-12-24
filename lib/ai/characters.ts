/** Product character names stay brand-fixed across locales. */
export const CHARACTER_NAMES: Readonly<Record<string, string>> = {
  fahes: "فاحص",
  khota: "خُطى",
  rasheed: "رشيد",
  kholasa: "خُلاصة",
  sada: "صدى"
};

/**
 * Display name for a character id. Unknown non-empty ids fall back to the id
 * itself; a missing/empty id returns `empty` (blank by default, or a caller's
 * own dash).
 */
export function characterLabel(id: unknown, empty = ""): string {
  if (!id) return empty;
  const key = String(id);
  return CHARACTER_NAMES[key] ?? key;
}
