"use client";

import { useMemo, useState } from "react";
import { api } from "@/lib/api/client";
import { detailEndpoint } from "@/lib/api/endpoints";
import { apiErrorMessage } from "@/lib/api/error-messages";
import { recordKey } from "@/lib/api/record-key";
import { isUnauthorizedError } from "@/lib/auth/session-expired";
import { useDictionary } from "@/lib/i18n/useDictionary";
import { toast } from "@/lib/ui/toast";
import {
  actionBusyKey,
  buildAskedBody,
  canDeleteRow,
  canEditRow,
  composeInput,
  createPayload,
  editPayload,
  nextActionStep,
  visibleRowActions,
  type ActionStep
} from "@/lib/ui/resource-actions";
import type { FormValues } from "@/components/data/ResourceFormModal";
import type {
  MutateConfig,
  MutationToastConfig,
  PendingRowAction,
  RowAction
} from "@/components/data/resource/types";
import type { AnyRecord } from "@/types/api";

export interface UseResourceActionsOptions {
  endpoint: string;
  rowActions: RowAction[];
  createConfig?: MutateConfig;
  editConfig?: MutateConfig;
  allowDelete?: boolean | ((row: AnyRecord) => boolean);
  hydrateDetail?: boolean;
  mutationToasts?: MutationToastConfig;
  reload: () => void;
}

/**
 * Detail, row-action and create/edit/delete state for ResourcePage.
 *
 * The interactive row-action flow is an explicit small state machine:
 * `confirm` -> `prompt` -> `compose` / `form` -> `run`, each step rendered by
 * an accessible dialog and resumed when the operator answers it.
 */
export function useResourceActions({
  endpoint,
  rowActions,
  createConfig,
  editConfig,
  allowDelete,
  hydrateDetail = false,
  mutationToasts,
  reload
}: UseResourceActionsOptions) {
  const dictionary = useDictionary();

  const [selected, setSelected] = useState<AnyRecord | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [actionBusy, setActionBusy] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [formBusy, setFormBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [compose, setCompose] = useState<PendingRowAction | null>(null);
  const [formAction, setFormAction] = useState<PendingRowAction | null>(null);
  const [confirmAction, setConfirmAction] = useState<PendingRowAction | null>(null);
  const [promptAction, setPromptAction] = useState<PendingRowAction | null>(null);
  const [promptError, setPromptError] = useState<string | null>(null);
  const [deleteOpen, setDeleteOpen] = useState(false);

  const editInitialValues = useMemo(
    () => (selected && editConfig?.fromRow ? editConfig.fromRow(selected) : undefined),
    [selected, editConfig]
  );

  const visibleActions = visibleRowActions(rowActions, selected);
  const canEdit = canEditRow(selected, editConfig);
  const canDelete = canDeleteRow(selected, allowDelete);

  /** Send the action request once every interactive step is answered. */
  async function performAction(action: RowAction, row: AnyRecord, body: unknown): Promise<boolean> {
    const key = actionBusyKey(action, row);
    setActionBusy(key);
    setActionError(null);
    try {
      const target = action.endpoint(row);
      const method = action.method ?? "POST";
      let responseData: unknown;
      if (method === "PATCH") responseData = (await api.patch(target, body ?? {})).data;
      else if (method === "DELETE") await api.delete(target);
      else responseData = (await api.post(target, body)).data;
      const successMessage = action.form?.successMessage?.(responseData) ?? action.successToast;
      if (successMessage) toast.success(successMessage);
      setSelected(null);
      setCompose(null);
      setFormAction(null);
      reload();
      return true;
    } catch (reason) {
      if (isUnauthorizedError(reason)) return false;
      const message = apiErrorMessage(reason, dictionary, dictionary.actionFailed);
      if (action.successToast) {
        toast.error(message);
      } else {
        setActionError(message);
        setFormError(message);
      }
      return false;
    } finally {
      setActionBusy(null);
    }
  }

  /** Open the first pending step for an action, or run it when none is pending. */
  function startAction(action: RowAction, row: AnyRecord, skip: ActionStep[] = [], bodyOverride?: unknown) {
    const step = nextActionStep(action, skip);
    switch (step) {
      case "confirm":
        setConfirmAction({ action, row });
        return;
      case "prompt":
        setPromptError(null);
        setPromptAction({ action, row });
        return;
      case "compose":
        setCompose({ action, row });
        return;
      case "form":
        setFormError(null);
        setFormAction({ action, row });
        return;
      case "run":
        void performAction(action, row, bodyOverride ?? action.body?.(row));
        return;
    }
  }

  function acceptActionConfirm() {
    if (!confirmAction) return;
    const { action, row } = confirmAction;
    setConfirmAction(null);
    startAction(action, row, ["confirm"]);
  }

  function cancelActionConfirm() {
    setConfirmAction(null);
  }

  function submitActionPrompt(input: string) {
    const pending = promptAction;
    const ask = pending?.action.ask;
    if (!pending || !ask) return;
    const built = buildAskedBody(input, pending.row, ask, {
      required: dictionary.promptRequired,
      failed: dictionary.actionFailed
    });
    if (!built.ok) {
      setPromptError(built.error);
      return;
    }
    setPromptError(null);
    setPromptAction(null);
    startAction(pending.action, pending.row, ["confirm", "prompt"], built.body);
  }

  function cancelActionPrompt() {
    setPromptAction(null);
    setPromptError(null);
  }

  async function submitCompose(values: FormValues) {
    if (!compose?.action.compose) return;
    const input = composeInput(values);
    if (!input) {
      setFormError(dictionary.promptRequired);
      return;
    }
    setFormBusy(true);
    setFormError(null);
    try {
      let body: unknown;
      try {
        body = compose.action.compose.buildBody(input, compose.row);
      } catch (reason) {
        setFormError(reason instanceof Error ? reason.message : dictionary.actionFailed);
        return;
      }
      await performAction(compose.action, compose.row, body);
    } finally {
      setFormBusy(false);
    }
  }

  async function submitFormAction(values: FormValues) {
    if (!formAction?.action.form) return;
    setFormBusy(true);
    setFormError(null);
    try {
      let body: unknown;
      try {
        body = formAction.action.form.buildBody(values, formAction.row);
      } catch (reason) {
        setFormError(reason instanceof Error ? reason.message : dictionary.actionFailed);
        return;
      }
      await performAction(formAction.action, formAction.row, body);
    } finally {
      setFormBusy(false);
    }
  }

  async function refreshDetail(row: AnyRecord | null | undefined = selected) {
    if (!row) return;
    const id = recordKey(row);
    if (!id) return;
    setDetailLoading(true);
    try {
      const response = await api.get<AnyRecord>(detailEndpoint(endpoint, id));
      setSelected(response.data);
      setActionError(null);
    } catch (reason) {
      if (isUnauthorizedError(reason)) return;
      setActionError(reason instanceof Error ? reason.message : dictionary.actionFailed);
    } finally {
      setDetailLoading(false);
    }
  }

  function openDetail(row: AnyRecord) {
    setSelected(row);
    setActionError(null);
    if (hydrateDetail) void refreshDetail(row);
  }

  function requestDelete() {
    if (!selected || !recordKey(selected) || !canDeleteRow(selected, allowDelete)) return;
    setDeleteOpen(true);
  }

  function cancelDelete() {
    setDeleteOpen(false);
  }

  async function confirmDelete() {
    setDeleteOpen(false);
    if (!selected || !canDeleteRow(selected, allowDelete)) return;
    const id = recordKey(selected);
    if (!id) return;
    setActionBusy("delete");
    setActionError(null);
    try {
      await api.delete(detailEndpoint(endpoint, id));
      if (mutationToasts?.deleteSuccess) toast.success(mutationToasts.deleteSuccess);
      setSelected(null);
      reload();
    } catch (reason) {
      if (isUnauthorizedError(reason)) return;
      const message = reason instanceof Error ? reason.message : dictionary.actionFailed;
      if (mutationToasts) toast.error(message);
      else setActionError(message);
    } finally {
      setActionBusy(null);
    }
  }

  function openCreate() {
    setFormError(null);
    setCreateOpen(true);
  }

  function closeCreate() {
    setCreateOpen(false);
  }

  async function submitCreate(values: FormValues) {
    if (!createConfig) return;
    setFormBusy(true);
    setFormError(null);
    try {
      await api.post(endpoint, createPayload(createConfig, values));
      if (mutationToasts?.createSuccess) toast.success(mutationToasts.createSuccess);
      setCreateOpen(false);
      reload();
    } catch (reason) {
      if (isUnauthorizedError(reason)) return;
      const message = apiErrorMessage(reason, dictionary, dictionary.actionFailed);
      if (mutationToasts) toast.error(message);
      else setFormError(message);
    } finally {
      setFormBusy(false);
    }
  }

  function openEdit() {
    setFormError(null);
    setEditOpen(true);
  }

  function closeEdit() {
    setEditOpen(false);
  }

  async function submitEdit(values: FormValues) {
    if (!editConfig || !selected) return;
    const id = recordKey(selected);
    if (!id) return;
    setFormBusy(true);
    setFormError(null);
    try {
      const body = editPayload(editConfig, values, selected);
      const target = detailEndpoint(endpoint, id);
      if (editConfig.method === "PUT") await api.put(target, body);
      else await api.patch(target, body);
      if (mutationToasts?.updateSuccess) toast.success(mutationToasts.updateSuccess);
      setEditOpen(false);
      setSelected(null);
      reload();
    } catch (reason) {
      if (isUnauthorizedError(reason)) return;
      const message = apiErrorMessage(reason, dictionary, dictionary.actionFailed);
      if (mutationToasts) toast.error(message);
      else setFormError(message);
    } finally {
      setFormBusy(false);
    }
  }

  return {
    selected,
    detailLoading,
    actionBusy,
    actionError,
    createOpen,
    editOpen,
    formBusy,
    formError,
    compose,
    formAction,
    confirmAction,
    promptAction,
    promptError,
    deleteOpen,
    editInitialValues,
    visibleActions,
    canEdit,
    canDelete,

    openDetail,
    refreshDetail,
    closeDetail() {
      setSelected(null);
    },
    requestAction(action: RowAction, row: AnyRecord) {
      startAction(action, row);
    },
    acceptActionConfirm,
    cancelActionConfirm,
    submitActionPrompt,
    cancelActionPrompt,
    closeCompose() {
      setCompose(null);
    },
    closeFormAction() {
      setFormAction(null);
    },
    submitCompose,
    submitFormAction,
    requestDelete,
    cancelDelete,
    confirmDelete,
    openCreate,
    closeCreate,
    submitCreate,
    openEdit,
    closeEdit,
    submitEdit
  };
}
