/** Splits a comma-separated role-code entry (Latin or Arabic comma), dropping blanks. */
export function parseRoleCodes(input: string): string[] {
  return input
    .split(/[,،]/)
    .map((part) => part.trim())
    .filter(Boolean);
}
