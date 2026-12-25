"use client";

import { Icon } from "@/components/ui/Icon";
import { recordKey } from "@/lib/api/record-key";
import { CellContent } from "@/components/data/resource/FormattedValue";
import type { Dictionary } from "@/lib/i18n/dictionaries";
import type { Column } from "@/components/data/resource/types";
import type { AnyRecord, Locale } from "@/types/api";

/**
 * Mobile card list shown alongside the table when `mobileCards` is enabled:
 * a `"title"` column heads each card and `true` columns become its fields.
 */
export function ResourceCards({
  titleColumn,
  fields,
  rows,
  dictionary,
  locale,
  onOpenDetail
}: {
  titleColumn: Column | undefined;
  fields: Column[];
  rows: AnyRecord[];
  dictionary: Dictionary;
  locale: Locale;
  onOpenDetail: (row: AnyRecord) => void;
}) {
  return (
    <ul className="resource-cards">
      {rows.map((row, index) => {
        const rowKey = recordKey(row) ?? String(index);
        return (
          <li key={rowKey} className="resource-card">
            <div className="resource-card__body">
              {titleColumn ? (
                <h3 className="resource-card__title">
                  <CellContent column={titleColumn} row={row} dictionary={dictionary} locale={locale} />
                </h3>
              ) : null}
              {fields.length ? (
                <dl className="resource-card__fields">
                  {fields.map((column) => (
                    <div key={column.key} className="resource-card__field">
                      <dt>{column.label}</dt>
                      <dd>
                        <CellContent column={column} row={row} dictionary={dictionary} locale={locale} />
                      </dd>
                    </div>
                  ))}
                </dl>
              ) : null}
            </div>
            <button
              type="button"
              className="table-action resource-card__action"
              aria-label={`${dictionary.details} — ${rowKey}`}
              onClick={() => onOpenDetail(row)}
            >
              <Icon name="eye" />
              {dictionary.details}
            </button>
          </li>
        );
      })}
    </ul>
  );
}
