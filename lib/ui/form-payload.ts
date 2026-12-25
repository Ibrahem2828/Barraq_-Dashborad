import type { FormField, FormValues } from "@/components/data/ResourceFormModal";

/**
 * Turn form state into the payload an endpoint expects.
 *
 * Moved out of ResourceFormModal so the ResourcePage action/payload rules can
 * be unit-tested in the node environment; ResourceFormModal re-exports it so
 * existing imports keep working.
 */
export function valuesToPayload(values: FormValues, fields: FormField[]): Record<string, unknown> {
  const payload: Record<string, unknown> = {};
  for (const field of fields) {
    const raw = values[field.key];
    if (field.type === "file") {
      if (raw instanceof File) payload[field.key] = raw;
      continue;
    }
    if (field.type === "checkbox") {
      payload[field.key] = Boolean(raw);
      continue;
    }
    if (field.type === "number") {
      const text = String(raw ?? "").trim();
      if (!text) {
        if (!field.required) continue;
        payload[field.key] = null;
      } else {
        payload[field.key] = Number(text);
      }
      continue;
    }
    const text = String(raw ?? "").trim();
    if (!text && !field.required) continue;
    payload[field.key] = text;
  }
  return payload;
}
