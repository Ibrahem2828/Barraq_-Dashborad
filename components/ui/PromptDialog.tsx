"use client";

import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { useDictionary } from "@/lib/i18n/useDictionary";
import { normalizePromptValue } from "@/lib/ui/prompt";

/**
 * Accessible replacement for `window.prompt`.
 *
 * Keeps the native contract callers rely on -- an initial value, required
 * (trimmed) input, Enter to submit, Escape to cancel -- while rendering a
 * labelled dialog with an inline error instead of the browser's unstyled box.
 * Mount it only while a prompt is pending (or toggle `open`) so `defaultValue`
 * seeds each new prompt.
 */
export function PromptDialog({
  open,
  title,
  message,
  defaultValue = "",
  placeholder,
  required = true,
  confirmLabel,
  cancelLabel,
  busy = false,
  error,
  onSubmit,
  onCancel
}: {
  open: boolean;
  /** Defaults to the dictionary's generic prompt title. */
  title?: string;
  /** Label shown above the input; the row action passes its question here. */
  message: string;
  defaultValue?: string;
  placeholder?: string;
  required?: boolean;
  confirmLabel?: string;
  cancelLabel?: string;
  busy?: boolean;
  /** Error reported by the caller (for example a rejected buildBody); keeps the dialog open. */
  error?: string | null;
  onSubmit: (value: string) => void;
  onCancel: () => void;
}) {
  const dictionary = useDictionary();
  const [value, setValue] = useState(defaultValue);
  const [localError, setLocalError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const inputId = useId();
  const errorId = useId();

  useEffect(() => {
    if (!open) return;
    setValue(defaultValue);
    setLocalError(null);
  }, [open, defaultValue]);

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const result = normalizePromptValue(value, required);
    if (!result.ok) {
      setLocalError(dictionary.promptRequired);
      inputRef.current?.focus();
      return;
    }
    setLocalError(null);
    onSubmit(result.value);
  }

  const shownError = localError ?? error ?? null;

  return (
    <Modal open={open} title={title ?? dictionary.promptTitle} onClose={onCancel} initialFocusRef={inputRef}>
      <form className="resource-form prompt-dialog" onSubmit={handleSubmit} noValidate>
        <label className="resource-form__field" htmlFor={inputId}>
          <span>{message}</span>
          <input
            ref={inputRef}
            id={inputId}
            name="value"
            type="text"
            value={value}
            placeholder={placeholder}
            disabled={busy}
            aria-required={required || undefined}
            aria-invalid={shownError ? true : undefined}
            aria-describedby={shownError ? errorId : undefined}
            onChange={(event) => {
              setValue(event.target.value);
              if (localError) setLocalError(null);
            }}
          />
        </label>
        {shownError ? (
          <p className="field__error" role="alert" id={errorId}>
            {shownError}
          </p>
        ) : null}
        <div className="resource-form__actions">
          <Button type="button" variant="ghost" onClick={onCancel} disabled={busy}>
            {cancelLabel ?? dictionary.cancel}
          </Button>
          <Button type="submit" disabled={busy}>
            {busy ? dictionary.executing : (confirmLabel ?? dictionary.confirm)}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
