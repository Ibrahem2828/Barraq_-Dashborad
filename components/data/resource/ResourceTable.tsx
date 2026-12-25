"use client";

import { Icon } from "@/components/ui/Icon";
import { recordKey } from "@/lib/api/record-key";
import { CellContent } from "@/components/data/resource/FormattedValue";
import type { Dictionary } from "@/lib/i18n/dictionaries";
import type { Column } from "@/components/data/resource/types";
import type { AnyRecord, Locale } from "@/types/api";

/** Desktop table for a resource list. Presentation only. */
export function ResourceTable({
  columns,
  rows,
  dictionary,
  locale,
  onOpenDetail
}: {
  columns: Column[];
  rows: AnyRecord[];
  dictionary: Dictionary;
  locale: Locale;
  onOpenDetail: (row: AnyRecord) => void;
}) {
  return (
    <div className="table-wrap resource-table-wrap">
      <table className="data-table" aria-label={dictionary.recordsTable}>
        <thead>
          <tr>
            {columns.map((column) => (
              <th key={column.key} scope="col">
                {column.label}
              </th>
            ))}
            <th className="actions-column" scope="col">
              {dictionary.actions}
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row, index) => {
            const rowKey = recordKey(row) ?? String(index);
            return (
              <tr key={rowKey}>
                {columns.map((column) => (
                  <td key={column.key}>
                    <CellContent column={column} row={row} dictionary={dictionary} locale={locale} />
                  </td>
                ))}
                <td>
                  <button
                    type="button"
                    className="table-action"
                    aria-label={`${dictionary.details} — ${rowKey}`}
                    onClick={() => onOpenDetail(row)}
                  >
                    <Icon name="eye" />
                    {dictionary.details}
                  </button>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
