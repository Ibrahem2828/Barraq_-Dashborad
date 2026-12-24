/**
 * Formats a byte count as B / KB / MB.
 *
 * Returns `empty` for values that are not a usable byte count (missing,
 * non-numeric, NaN or negative) so each caller can keep its own placeholder:
 * a detail field reads "—" while an optional attachment stays blank.
 */
export function formatBytes(size: unknown, empty = "—"): string {
  if (typeof size !== "number" || Number.isNaN(size) || size < 0) return empty;
  if (size < 1024) return `${size} B`;
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KB`;
  return `${(size / (1024 * 1024)).toFixed(1)} MB`;
}
