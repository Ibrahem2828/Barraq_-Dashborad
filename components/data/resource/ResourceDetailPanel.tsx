"use client";

import type { ReactNode } from "react";
import { Modal } from "@/components/ui/Modal";
import { LoadingState } from "@/components/ui/States";
import { FormattedValue } from "@/components/data/resource/FormattedValue";
import { formatValue, inferDetailType } from "@/lib/ui/format-value";
import { detailFields } from "@/lib/ui/resource-actions";
import type { Dictionary } from "@/lib/i18n/dictionaries";
import type { AnyRecord, Locale } from "@/types/api";

/**
 * The record detail modal: raw field list (unless the page supplies its own
 * layout), plus render slots for page-specific extras and row actions.
 */
export function ResourceDetailPanel({
  selected,
  title,
  detailLoading,
  omitKeys,
  hideDefaultDetail,
  dictionary,
  locale,
  onClose,
  renderExtra,
  renderActions
}: {
  selected: AnyRecord | null;
  title: string;
  detailLoading: boolean;
  omitKeys: string[];
  hideDefaultDetail: boolean;
  dictionary: Dictionary;
  locale: Locale;
  onClose: () => void;
  renderExtra?: (row: AnyRecord) => ReactNode;
  renderActions?: (row: AnyRecord) => ReactNode;
}) {
  return (
    <Modal open={Boolean(selected)} title={title} onClose={onClose}>
      {selected ? (
        <>
          {detailLoading ? <LoadingState /> : null}
          {hideDefaultDetail ? null : (
            <dl className="record-details">
              {detailFields(selected, omitKeys).map(([key, value]) => (
                <div key={key}>
                  <dt>{key}</dt>
                  <dd>
                    <FormattedValue
                      value={formatValue(value, inferDetailType(key, value), dictionary, locale)}
                    />
                  </dd>
                </div>
              ))}
            </dl>
          )}
          {renderExtra?.(selected)}
          {renderActions?.(selected)}
        </>
      ) : null}
    </Modal>
  );
}
