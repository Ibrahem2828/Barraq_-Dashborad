function pad(value: number): string {
  return String(value).padStart(2, "0");
}

/** Formats an ISO instant as a zero-padded local `datetime-local` value. */
export function toLocalInput(iso?: string | null): string {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/** Converts a local `datetime-local` value to an ISO instant. */
export function toIso(local: string): string {
  return new Date(local).toISOString();
}
