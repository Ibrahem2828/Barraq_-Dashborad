import { recordKey } from "@/lib/api/record-key";
import { valuesToPayload } from "@/lib/ui/form-payload";
import type { FormValues } from "@/components/data/ResourceFormModal";
import type { MutateConfig, RowAction } from "@/components/data/resource/types";
import type { AnyRecord } from "@/types/api";

/**
 * Pure rules behind ResourcePage's action engine.
 *
 * Kept free of React and the API client so the interactive flows
 * (confirm -> prompt -> compose -> form -> run) can be unit-tested in the
 * node environment.
 */

/** One interactive step an action asks for before it can run. */
export type ActionStep = "confirm" | "prompt" | "compose" | "form" | "run";

/** Busy-key identity for a running action, matching the record it targets. */
export function actionBusyKey(action: Pick<RowAction, "label">, row: AnyRecord): string {
  return `${action.label}-${recordKey(row) ?? "record"}`;
}

/** Row actions visible for the selected record (or none when nothing is selected). */
export function visibleRowActions(actions: RowAction[], row: AnyRecord | null): RowAction[] {
  if (!row) return [];
  return actions.filter((action) => action.visible?.(row) ?? true);
}

export function canEditRow(row: AnyRecord | null, config: MutateConfig | undefined): boolean {
  return Boolean(row && config && (config.allow?.(row) ?? true));
}

export function canDeleteRow(
  row: AnyRecord | null,
  allowDelete: boolean | ((row: AnyRecord) => boolean) | undefined
): boolean {
  if (!row) return false;
  return typeof allowDelete === "function" ? allowDelete(row) : Boolean(allowDelete);
}

/** Which step comes next for an action, optionally skipping steps already handled. */
export function nextActionStep(action: RowAction, skip: readonly ActionStep[] = []): ActionStep {
  if (action.confirm && !skip.includes("confirm")) return "confirm";
  if (action.ask && !skip.includes("prompt")) return "prompt";
  if (action.compose && !skip.includes("compose")) return "compose";
  if (action.form && !skip.includes("form")) return "form";
  return "run";
}

/** Fields shown by the default detail list: everything except omitted keys and raw messages. */
export function detailFields(row: AnyRecord, omitKeys: readonly string[]): Array<[string, unknown]> {
  return Object.entries(row).filter(([key]) => !omitKeys.includes(key) && key !== "messages");
}

export type AskedBodyResult = { ok: true; body: unknown } | { ok: false; error: string };

/**
 * Turn a prompt answer into a request body. Empty (after trimming) input is
 * rejected with the required message; a throwing `buildBody` is reported with
 * its own message (or the generic failure fallback), never sent to the API.
 */
export function buildAskedBody(
  input: string,
  row: AnyRecord,
  ask: NonNullable<RowAction["ask"]>,
  messages: { required: string; failed: string }
): AskedBodyResult {
  const trimmed = input.trim();
  if (!trimmed) return { ok: false, error: messages.required };
  try {
    return { ok: true, body: ask.buildBody(trimmed, row) };
  } catch (reason) {
    return { ok: false, error: reason instanceof Error ? reason.message : messages.failed };
  }
}

/** Create request body: custom `toBody`, otherwise the typed form payload. */
export function createPayload(
  config: Pick<MutateConfig, "fields" | "toBody">,
  values: FormValues
): unknown {
  return config.toBody?.(values) ?? valuesToPayload(values, config.fields);
}

/** Edit request body: custom `toBody` (with the original record), otherwise the typed form payload. */
export function editPayload(
  config: Pick<MutateConfig, "fields" | "toBody">,
  values: FormValues,
  row: AnyRecord
): unknown {
  return config.toBody?.(values, row) ?? valuesToPayload(values, config.fields);
}

/** Compose modal text, trimmed the same way the old prompt path trimmed its input. */
export function composeInput(values: FormValues): string {
  return String(values.message ?? "").trim();
}

/** Whether the current empty result is the effect of a search or filter. */
export function isFilteredQuery(search: string, filterValues: Record<string, string>): boolean {
  return Boolean(search) || Object.values(filterValues).some(Boolean);
}
