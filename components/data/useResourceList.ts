"use client";

import { useMemo, useState } from "react";
import { useResource, type ResourceQuery } from "@/components/data/useResource";
import { isFilteredQuery } from "@/lib/ui/resource-actions";
import type { Dictionary } from "@/lib/i18n/dictionaries";
import type { FilterOption } from "@/components/data/resource/types";

export interface UseResourceListOptions {
  endpoint: string;
  pageSize: number;
  defaultOrdering: string;
  orderingOptions?: FilterOption[];
  dictionary: Pick<Dictionary, "newest" | "oldest" | "idAsc" | "idDesc">;
}

/**
 * List state for a resource endpoint: search, filters, ordering and page are
 * composed into the query object handed to `useResource`, so the query key,
 * cache and reload behaviour stay identical to every other resource page.
 */
export function useResourceList({
  endpoint,
  pageSize,
  defaultOrdering,
  orderingOptions,
  dictionary
}: UseResourceListOptions) {
  const [search, setSearch] = useState("");
  const [searchInput, setSearchInput] = useState("");
  const [ordering, setOrdering] = useState(defaultOrdering);
  const [page, setPage] = useState(1);
  const [filterValues, setFilterValues] = useState<Record<string, string>>({});

  const sortOptions = orderingOptions ?? [
    { value: "-created_at", label: dictionary.newest },
    { value: "created_at", label: dictionary.oldest },
    { value: "id", label: dictionary.idAsc },
    { value: "-id", label: dictionary.idDesc }
  ];

  // An empty result under a search or filter means something different from
  // an empty resource, and deserves different words.
  const filtered = isFilteredQuery(search, filterValues);

  const query = useMemo<ResourceQuery>(
    () => ({ search, ordering, page, page_size: pageSize, ...filterValues }),
    [search, ordering, page, pageSize, filterValues]
  );
  const { data, loading, error, reload } = useResource(endpoint, query);
  const pages = Math.max(1, Math.ceil(data.count / pageSize));

  return {
    data,
    loading,
    error,
    reload,
    pages,
    page,
    filtered,
    query,
    searchInput,
    setSearchInput,
    /** Apply the typed search and return to the first page. */
    submitSearch() {
      setPage(1);
      setSearch(searchInput.trim());
    },
    ordering,
    sortOptions,
    changeOrdering(value: string) {
      setPage(1);
      setOrdering(value);
    },
    filterValues,
    changeFilter(key: string, value: string) {
      setPage(1);
      setFilterValues((current) => ({ ...current, [key]: value }));
    },
    previousPage() {
      setPage((value) => Math.max(1, value - 1));
    },
    nextPage() {
      setPage((value) => Math.min(pages, value + 1));
    }
  };
}
