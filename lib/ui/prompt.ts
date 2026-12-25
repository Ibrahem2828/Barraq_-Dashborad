/**
 * Pure input rules shared by PromptDialog and the row-action engine.
 *
 * Native `window.prompt` returned the raw string and callers trimmed it; the
 * in-app dialog keeps the same contract: the submitted value is trimmed and,
 * when required, an empty value is rejected with a message instead of being
 * sent to the API.
 */
export type PromptValueResult =
  | { ok: true; value: string }
  | { ok: false; error: "required" };

export function normalizePromptValue(input: string, required = true): PromptValueResult {
  const value = input.trim();
  if (required && !value) return { ok: false, error: "required" };
  return { ok: true, value };
}
