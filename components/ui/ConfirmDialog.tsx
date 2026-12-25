"use client";

import { useId } from "react";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { useDictionary } from "@/lib/i18n/useDictionary";

/**
 * Accessible replacement for `window.confirm`.
 *
 * Built on Modal, so it inherits the dialog role, the forced focus trap,
 * Escape-to-cancel and focus restoration to the control that opened it. The
 * button labels come from the active locale's dictionary unless the caller
 * names a more specific action ("Delete", "Archive", ...).
 */
export function ConfirmDialog({
  open,
  title,
  message,
  confirmLabel,
  cancelLabel,
  tone = "primary",
  busy = false,
  onConfirm,
  onCancel
}: {
  open: boolean;
  /** Defaults to the dictionary's generic confirmation title. */
  title?: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: "primary" | "danger";
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const dictionary = useDictionary();
  const messageId = useId();

  return (
    <Modal open={open} title={title ?? dictionary.confirmTitle} onClose={onCancel}>
      <div className="confirm-dialog">
        <p id={messageId}>{message}</p>
        <div className="resource-form__actions">
          <Button variant="ghost" onClick={onCancel} disabled={busy}>
            {cancelLabel ?? dictionary.cancel}
          </Button>
          <Button
            variant={tone === "danger" ? "danger" : "primary"}
            onClick={onConfirm}
            disabled={busy}
            aria-describedby={messageId}
          >
            {busy ? dictionary.executing : (confirmLabel ?? dictionary.confirm)}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
