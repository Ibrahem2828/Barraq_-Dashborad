import { formatDate, formatNumber } from "@/lib/i18n/formats";
import type { Column, ColumnType } from "@/components/data/resource/types";
import type { AnyRecord, Locale } from "@/types/api";

/**
 * Pure value-formatting layer extracted from ResourcePage.
 *
 * `formatValue` does not render anything: it turns a raw cell value and a
 * column type into a small plain-object descriptor. The React view
 * (`components/data/resource/FormattedValue.tsx`) maps that descriptor to the
 * exact DOM the page has always rendered, which keeps this module runnable in
 * the node test environment.
 */
export type FormattedValue =
  | { kind: "empty" }
  | { kind: "status"; value: unknown }
  | { kind: "date"; text: string }
  | { kind: "number"; text: string }
  | { kind: "user"; initial: string; name: string; email: string }
  | { kind: "json"; text: string }
  | { kind: "text"; text: string };

export type LabelDictionary = { yes: string; no: string };

/** Read a possibly dotted key ("user.email") out of a row. */
export function valueAt(row: AnyRecord, key: string): unknown {
  return key.split(".").reduce<unknown>(
    (current, part) => (current && typeof current === "object" ? (current as AnyRecord)[part] : undefined),
    row
  );
}

/** Choose how a raw detail-panel value should be rendered from its key and shape. */
export function inferDetailType(key: string, value: unknown): ColumnType {
  if (typeof value === "object") return "json";
  if (key.includes("date") || key.endsWith("_at")) return "date";
  if (key === "status") return "status";
  return "text";
}

export function formatValue(
  value: unknown,
  type: Column["type"],
  dictionary: LabelDictionary,
  locale: Locale
): FormattedValue {
  if (value === null || value === undefined || value === "") return { kind: "empty" };
  if (type === "status") return { kind: "status", value };
  if (type === "date") {
    const text = formatDate(String(value), locale);
    return { kind: "date", text: text ?? String(value) };
  }
  if (type === "number") return { kind: "number", text: formatNumber(Number(value), locale) };
  if (type === "user" && typeof value === "object") {
    const user = value as AnyRecord;
    return {
      kind: "user",
      initial: String(user.full_name ?? user.email ?? "?").slice(0, 1),
      name: String(user.full_name ?? "—"),
      email: String(user.email ?? "")
    };
  }
  if (type === "json") return { kind: "json", text: JSON.stringify(value) ?? String(value) };
  if (typeof value === "boolean") return { kind: "text", text: value ? dictionary.yes : dictionary.no };
  if (Array.isArray(value)) return { kind: "text", text: value.join(locale === "en" ? ", " : "، ") };
  if (typeof value === "object") return { kind: "text", text: JSON.stringify(value) ?? String(value) };
  return { kind: "text", text: String(value) };
}
