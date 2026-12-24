export type SeedValue = string | number | boolean | File | null;
export type SeedValues = Record<string, SeedValue>;
export interface SeedField {
  key: string;
  type?: string;
}

/**
 * Initial state for a form modal: seeds from `initialValues`, otherwise a
 * type-appropriate blank for each field.
 */
export function buildInitialValues(
  fields: readonly SeedField[],
  initialValues?: SeedValues
): SeedValues {
  const next: SeedValues = {};
  for (const field of fields) {
    const seed = initialValues?.[field.key];
    if (seed !== undefined) next[field.key] = seed;
    else if (field.type === "checkbox") next[field.key] = false;
    else if (field.type === "number") next[field.key] = "";
    else if (field.type === "file") next[field.key] = null;
    else next[field.key] = "";
  }
  return next;
}

function seedValueKey(value: SeedValue): string {
  if (value === null) return "null";
  if (typeof value === "string") return `s:${value}`;
  if (typeof value === "number") return `n:${value}`;
  if (typeof value === "boolean") return `b:${value}`;
  if (typeof File !== "undefined" && value instanceof File) {
    return `f:${value.name}:${value.size}:${value.lastModified}`;
  }
  return `o:${String(value)}`;
}

/**
 * Identity of what a form modal is editing. When the caller can name the
 * record (`recordKey`), that alone decides; otherwise the seed content is
 * compared structurally so a fresh object with the same values from a parent
 * re-render or refetch does not reset the user's input.
 */
export function formSeedKey(
  recordKey: string | number | null | undefined,
  initialValues?: SeedValues
): string {
  if (recordKey !== undefined && recordKey !== null && recordKey !== "") {
    return `record:${String(recordKey)}`;
  }
  if (!initialValues) return "blank";
  const keys = Object.keys(initialValues).sort();
  return `values:${keys.map((key) => `${key}=${seedValueKey(initialValues[key])}`).join("|")}`;
}
