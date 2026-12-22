"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback } from "react";
import { Card } from "@/components/ui/Card";
import { PageHeader } from "@/components/ui/PageHeader";
import { EmptyState, ErrorState, LoadingState } from "@/components/ui/States";
import { api } from "@/lib/api/client";
import { endpoints } from "@/lib/api/endpoints";
import { isUnauthorizedError } from "@/lib/auth/session-expired";
import { useDictionary, useLocale } from "@/lib/i18n/useDictionary";
import { dashboardKeys } from "@/lib/query/keys";
import { localeTagFor } from "@/lib/i18n/formats";

interface DailyPoint {
  date: string;
  job_count: number;
  cost_usd: number;
  total_tokens: number;
}

interface CharacterUsage {
  character: string;
  job_count: number;
  cost_usd: number;
  total_tokens: number;
}

interface UsageSummary {
  range_days: number;
  totals: {
    job_count: number;
    completed_count: number;
    input_tokens: number;
    output_tokens: number;
    total_tokens: number;
    cost_usd: number;
  };
  month_to_date: { year_month: string; job_count: number; cost_usd: number };
  daily: DailyPoint[];
  by_character: CharacterUsage[];
}

const characterLabels: Record<string, string> = {
  fahes: "فاحص",
  khota: "خُطى",
  rasheed: "رشيد",
  kholasa: "خُلاصة",
  sada: "صدى"
};

function normalize(payload: Partial<UsageSummary> | null | undefined): UsageSummary {
  if (!payload?.totals || !payload.month_to_date || !Array.isArray(payload.daily) ||
    !Array.isArray(payload.by_character) || !Number.isInteger(payload.range_days) ||
    ![payload.totals.job_count, payload.totals.completed_count, payload.totals.total_tokens].every(Number.isSafeInteger)) {
    throw Error("Incomplete usage report");
  }
  return payload as UsageSummary;
}

export function AIUsageDashboard() {
  const dictionary = useDictionary();
  const locale = useLocale();
  const numberLocale = localeTagFor(locale);
  const queryClient = useQueryClient();

  const result = useQuery({
    queryKey: dashboardKeys.aiUsage,
    queryFn: async () => {
      const response = await api.get<Partial<UsageSummary>>(endpoints.admin.aiUsage, { days: 30 });
      return normalize(response.data);
    },
    retry: (failureCount, reason) => {
      if (isUnauthorizedError(reason)) return false;
      return failureCount < 1;
    }
  });

  const reload = useCallback(() => {
    void queryClient.invalidateQueries({ queryKey: dashboardKeys.aiUsage });
  }, [queryClient]);

  const loading = result.isFetching;
  const error =
    result.error && !isUnauthorizedError(result.error)
      ? result.error instanceof Error
        ? result.error.message
        : dictionary.loadFailed
      : null;

  if (loading) {
    return (
      <>
        <PageHeader title={dictionary.aiUsage} description={dictionary.aiUsageDesc} />
        <Card>
          <LoadingState />
        </Card>
      </>
    );
  }

  if (error || !result.data) {
    return (
      <>
        <PageHeader title={dictionary.aiUsage} description={dictionary.aiUsageDesc} />
        <ErrorState message={dictionary.loadFailed} onRetry={reload} />
      </>
    );
  }

  const safe = result.data;
  const formatUsd = (value: number) => Number(value)>0 && Number.isFinite(Number(value)) ? "$"+Number(value).toLocaleString(numberLocale,{ minimumFractionDigits:2, maximumFractionDigits:6 }) : "—";
  const maxDailyCost = Math.max(1e-9, ...safe.daily.map((point) => Number(point.cost_usd)||0));
  const hasData = safe.totals.job_count > 0;

  return (
    <>
      <PageHeader title={dictionary.aiUsage} description={dictionary.aiUsageDesc} />
      <Card className="ai-metrics-strip">
        <div>
          <span>{dictionary.aiUsageTotalCost}</span>
          <strong>{formatUsd(safe.totals.cost_usd)}</strong>
        </div>
        <div>
          <span>{dictionary.aiUsageMonthToDate}</span>
          <strong>{formatUsd(safe.month_to_date.cost_usd)}</strong>
        </div>
        <div>
          <span>{dictionary.aiUsageTotalTokens}</span>
          <strong>{safe.totals.total_tokens>0?safe.totals.total_tokens.toLocaleString(numberLocale):"—"}</strong>
        </div>
        <div>
          <span>{dictionary.aiUsageCompletedJobs}</span>
          <strong>{safe.totals.completed_count.toLocaleString(numberLocale)}</strong>
        </div>
      </Card>

      {!hasData ? (
        <EmptyState title={dictionary.aiUsageNoData} description={dictionary.aiUsageDesc} />
      ) : (
        <div className="ai-usage-grid">
          <Card className="ai-usage-chart">
            <header>
              <h3>{dictionary.aiUsageDailyTrend}</h3>
              <span>
                {dictionary.aiUsageRangeLabel} {safe.range_days} {dictionary.aiUsageRangeDays}
              </span>
            </header>
            <div className="ai-usage-bars" role="img" aria-label={dictionary.aiUsageDailyTrend}>
              {safe.daily.map((point) => (
                <div key={point.date} className="ai-usage-bar-col" title={`${point.date}: ${formatUsd(point.cost_usd)}`}>
                  <div className="ai-usage-bar" style={{ height: `${point.cost_usd>0 ? Math.max(2, (point.cost_usd / maxDailyCost) * 100) : 0}%` }} />
                </div>
              ))}
            </div>
          </Card>

          <Card className="ai-usage-by-character">
            <header>
              <h3>{dictionary.aiUsageByCharacter}</h3>
            </header>
            <table>
              <tbody>
                {safe.by_character.map((row) => (
                  <tr key={row.character}>
                    <td>{characterLabels[row.character] ?? row.character}</td>
                    <td>{row.job_count.toLocaleString(numberLocale)}</td>
                    <td>{formatUsd(row.cost_usd)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
        </div>
      )}
    </>
  );
}
