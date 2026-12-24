"use client";

import { Card } from "@/components/ui/Card";
import { Icon } from "@/components/ui/Icon";
import { localeTagFor } from "@/lib/i18n/formats";
import { useLocale } from "@/lib/i18n/useDictionary";
import type { Locale } from "@/types/api";

type MetricTone = "purple" | "green" | "blue" | "pink" | "gold" | "red";
type MetricIcon = "users" | "file" | "quiz" | "spark" | "credit" | "support";

export function MetricCard({
  title,
  value,
  detail,
  icon,
  tone,
  locale
}: {
  title: string;
  value: number | string;
  detail: string;
  icon: MetricIcon;
  tone: MetricTone;
  /** Overrides the dictionary locale when a caller already resolved it. */
  locale?: Locale;
}) {
  const contextLocale = useLocale();
  const activeLocale = locale ?? contextLocale;
  return (
    <Card className={`metric-card metric-card--${tone}`} interactive>
      <div className="metric-card__icon">
        <Icon name={icon} />
      </div>
      <div>
        <span>{title}</span>
        <strong>
          {typeof value === "number" ? value.toLocaleString(localeTagFor(activeLocale)) : value}
        </strong>
        <small>{detail}</small>
      </div>
    </Card>
  );
}
