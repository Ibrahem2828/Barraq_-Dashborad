"use client";

import { Badge } from "@/components/ui/Badge";
import { formatValue, valueAt, type FormattedValue as FormattedValueModel } from "@/lib/ui/format-value";
import type { Dictionary } from "@/lib/i18n/dictionaries";
import type { Column } from "@/components/data/resource/types";
import type { AnyRecord, Locale } from "@/types/api";

/** Renders a `FormattedValue` descriptor with the exact markup the table has always used. */
export function FormattedValue({ value }: { value: FormattedValueModel }) {
  switch (value.kind) {
    case "empty":
      return <span className="muted">—</span>;
    case "status":
      return <Badge value={value.value} />;
    case "date":
    case "number":
    case "text":
      return <>{value.text}</>;
    case "user":
      return (
        <div className="user-cell">
          <span className="avatar" aria-hidden="true">
            {value.initial}
          </span>
          <span>
            <strong>{value.name}</strong>
            <small>{value.email}</small>
          </span>
        </div>
      );
    case "json":
      return <code className="json-preview">{value.text}</code>;
  }
}

/** A column's custom renderer when it has one, otherwise the formatted cell value. */
export function CellContent({
  column,
  row,
  dictionary,
  locale
}: {
  column: Column;
  row: AnyRecord;
  dictionary: Dictionary;
  locale: Locale;
}) {
  if (column.render) return <>{column.render(row)}</>;
  return <FormattedValue value={formatValue(valueAt(row, column.key), column.type, dictionary, locale)} />;
}
