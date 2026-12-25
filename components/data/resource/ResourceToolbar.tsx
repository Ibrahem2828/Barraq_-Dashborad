"use client";

import { Icon } from "@/components/ui/Icon";
import type { Dictionary } from "@/lib/i18n/dictionaries";
import type { FilterConfig, FilterOption } from "@/components/data/resource/types";

/**
 * Search, filter and ordering controls above a resource list.
 * Presentation only: state lives in `useResourceList`.
 */
export function ResourceToolbar({
  dictionary,
  searchInput,
  onSearchInputChange,
  onSearchSubmit,
  filters,
  filterValues,
  onFilterChange,
  ordering,
  orderingOptions,
  onOrderingChange
}: {
  dictionary: Pick<
    Dictionary,
    "searchRecords" | "searchRecordsAria" | "searchAction" | "all" | "ordering"
  >;
  searchInput: string;
  onSearchInputChange: (value: string) => void;
  onSearchSubmit: () => void;
  filters: FilterConfig[];
  filterValues: Record<string, string>;
  onFilterChange: (key: string, value: string) => void;
  ordering: string;
  orderingOptions: FilterOption[];
  onOrderingChange: (value: string) => void;
}) {
  return (
    <form
      className="toolbar"
      onSubmit={(event) => {
        event.preventDefault();
        onSearchSubmit();
      }}
    >
      <label className="search-box">
        <Icon name="search" />
        <input
          value={searchInput}
          onChange={(event) => onSearchInputChange(event.target.value)}
          placeholder={dictionary.searchRecords}
          aria-label={dictionary.searchRecordsAria}
        />
        <button type="submit">{dictionary.searchAction}</button>
      </label>
      <div className="filters">
        {filters.map((filter) => (
          <label key={filter.key}>
            <span>{filter.label}</span>
            <select
              value={filterValues[filter.key] ?? ""}
              aria-label={filter.label}
              onChange={(event) => onFilterChange(filter.key, event.target.value)}
            >
              <option value="">{filter.emptyLabel ?? dictionary.all}</option>
              {filter.options.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>
        ))}
        <label>
          <span>{dictionary.ordering}</span>
          <select
            value={ordering}
            aria-label={dictionary.ordering}
            onChange={(event) => onOrderingChange(event.target.value)}
          >
            {orderingOptions.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </label>
      </div>
    </form>
  );
}
