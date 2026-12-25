"use client";

import { Button } from "@/components/ui/Button";
import { formatNumber } from "@/lib/i18n/formats";
import type { Dictionary } from "@/lib/i18n/dictionaries";
import type { Locale } from "@/types/api";

/** Record count and prev/next footer for a resource list. */
export function ResourcePagination({
  count,
  page,
  pages,
  dictionary,
  locale,
  onPrevious,
  onNext
}: {
  count: number;
  page: number;
  pages: number;
  dictionary: Pick<Dictionary, "records" | "previous" | "page" | "pageOf" | "next">;
  locale: Locale;
  onPrevious: () => void;
  onNext: () => void;
}) {
  return (
    <footer className="pagination">
      <span>
        {formatNumber(count, locale)} {dictionary.records}
      </span>
      <div>
        <Button size="sm" variant="ghost" disabled={page <= 1} onClick={onPrevious}>
          {dictionary.previous}
        </Button>
        <span>
          {dictionary.page} {page} {dictionary.pageOf} {pages}
        </span>
        <Button size="sm" variant="ghost" disabled={page >= pages} onClick={onNext}>
          {dictionary.next}
        </Button>
      </div>
    </footer>
  );
}
