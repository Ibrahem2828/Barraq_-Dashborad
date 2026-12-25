import type { ReactNode } from "react";
import type { FormField, FormValues } from "@/components/data/ResourceFormModal";
import type { AnyRecord } from "@/types/api";

export interface Column {
  key: string;
  label: string;
  type?: ColumnType;
  render?: (row: AnyRecord) => ReactNode;
  /**
   * Opt-in mobile card field when `mobileCards` is enabled on ResourcePage.
   * `"title"` = primary heading; `true` = secondary field on the card.
   */
  mobile?: boolean | "title";
}

export type ColumnType = "text" | "date" | "status" | "number" | "user" | "json";

export interface RowAction {
  label: string;
  variant?: "primary" | "secondary" | "danger" | "ghost";
  visible?: (row: AnyRecord) => boolean;
  endpoint: (row: AnyRecord) => string;
  method?: "POST" | "PATCH" | "DELETE";
  body?: (row: AnyRecord) => unknown;
  ask?: {
    message: string;
    /** Initial input value; the operator's edit is kept if validation fails. */
    defaultValue?: string;
    buildBody: (input: string, row: AnyRecord) => unknown;
  };
  /** Opens a textarea/modal composer instead of an in-app prompt. */
  compose?: {
    title: string;
    label: string;
    placeholder?: string;
    buildBody: (input: string, row: AnyRecord) => unknown;
  };
  /**
   * Opens a multi-field form (validated by `buildBody`, which may throw an
   * Error whose message is shown inline) instead of a single prompt.
   * Errors stay inside the form; `successMessage` picks the toast from the
   * response, so a repeated request can say it changed nothing.
   */
  form?: {
    title: string;
    fields: FormField[];
    submitLabel?: string;
    buildBody: (values: FormValues, row: AnyRecord) => unknown;
    successMessage?: (response: unknown) => string | undefined;
  };
  confirm?: string;
  /** Opt-in: toast on success; API errors use toast instead of inline. */
  successToast?: string;
}

export interface FilterOption {
  label: string;
  value: string;
}

export interface FilterConfig {
  key: string;
  label: string;
  options: FilterOption[];
  /** Label of the empty choice; "all" unless the endpoint applies a default (e.g. "last 30 days"). */
  emptyLabel?: string;
}

export interface MutateConfig {
  title: string;
  fields: FormField[];
  /** Default PATCH for edit. Use PUT when the contract requires it. */
  method?: "PATCH" | "PUT";
  toBody?: (values: FormValues, row?: AnyRecord | null) => unknown;
  fromRow?: (row: AnyRecord) => FormValues;
  allow?: (row: AnyRecord) => boolean;
}

/** Name used by callers that describe the create modal on its own. */
export type CreateConfig = MutateConfig;
/** Name used by callers that describe the edit modal on its own. */
export type EditConfig = MutateConfig;

/** Opt-in toast feedback for create/update/delete. Off by default for all resources. */
export interface MutationToastConfig {
  createSuccess?: string;
  updateSuccess?: string;
  deleteSuccess?: string;
}

/** A row action paired with the record it was triggered for. */
export interface PendingRowAction {
  action: RowAction;
  row: AnyRecord;
}
