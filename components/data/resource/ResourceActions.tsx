"use client";

import { Button } from "@/components/ui/Button";
import { actionBusyKey } from "@/lib/ui/resource-actions";
import type { Dictionary } from "@/lib/i18n/dictionaries";
import type { RowAction } from "@/components/data/resource/types";
import type { AnyRecord } from "@/types/api";

/**
 * Edit / delete / custom row-action buttons at the bottom of the detail modal.
 * The first click on an action only *requests* it; the action engine decides
 * whether to confirm, prompt, compose, open a form or run immediately.
 */
export function ResourceActions({
  row,
  actions,
  canEdit,
  canDelete,
  busyKey,
  dictionary,
  onEdit,
  onDelete,
  onAction
}: {
  row: AnyRecord;
  actions: RowAction[];
  canEdit: boolean;
  canDelete: boolean;
  busyKey: string | null;
  dictionary: Pick<Dictionary, "editRecord" | "deleteRecord" | "executing">;
  onEdit: () => void;
  onDelete: () => void;
  onAction: (action: RowAction, row: AnyRecord) => void;
}) {
  return (
    <div className="record-actions">
      {canEdit ? (
        <Button variant="secondary" onClick={onEdit}>
          {dictionary.editRecord}
        </Button>
      ) : null}
      {canDelete ? (
        <Button variant="danger" disabled={busyKey !== null} onClick={onDelete}>
          {busyKey === "delete" ? dictionary.executing : dictionary.deleteRecord}
        </Button>
      ) : null}
      {actions.map((action) => {
        const key = actionBusyKey(action, row);
        return (
          <Button
            key={action.label}
            variant={action.variant ?? "secondary"}
            disabled={busyKey !== null}
            onClick={() => onAction(action, row)}
          >
            {busyKey === key ? dictionary.executing : action.label}
          </Button>
        );
      })}
    </div>
  );
}
