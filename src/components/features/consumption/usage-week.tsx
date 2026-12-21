import { useTranslations } from "next-intl";
import { HourBarChart, type HourBar } from "@/components/charts/hour-bar-chart";
import { StatCard } from "@/components/ui/stat-card";
import { StatusMessage } from "@/components/ui/status-message";
import type { ConsumptionDay, ConsumptionHour } from "@/lib/calc/consumption";
import type { ConsumptionWeek } from "@/lib/services/get-consumption-week";
import { UsageDayList, type UsageDayItem } from "./usage-day-list";
import {
  useConsumptionFormat,
  type ConsumptionFormat,
} from "./use-consumption-format";

type UsageTranslations = ReturnType<typeof useTranslations<"usage">>;

// #region Components

/** Consumption for the week: the total, a bar per day, and each day's hours behind a press. */
export function UsageWeek({ week }: { week: ConsumptionWeek }) {
  const t = useTranslations("usage");
  const format = useConsumptionFormat();

  if (week.totalKwh === undefined) {
    return (
      <div className="flex flex-col gap-4">
        <SeveralMetersNote meterCount={week.electricityMeterCount} />
        <StatusMessage kind="empty" title={t("empty.title")}>
          {t("empty.text")}
        </StatusMessage>
      </div>
    );
  }

  const isIncomplete = week.missingHourCount > 0;
  const missingNote = isIncomplete
    ? t("missingHoursTotal", { count: week.missingHourCount })
    : undefined;
  const dayBars = week.days.map((day) => toDayBar(day, format, t));
  const newestFirst = week.days.toReversed();
  const dayItems = newestFirst.map((day) => toDayItem(day, format, t));

  return (
    <div className="flex flex-col gap-8">
      <SeveralMetersNote meterCount={week.electricityMeterCount} />
      <section>
        <p className="mb-2 text-subheadline text-muted-foreground">
          {format.period(week.period)}
        </p>
        <StatCard
          label={t("totalLabel")}
          value={format.totalKwh(week.totalKwh)}
          note={missingNote}
        />
      </section>
      {/* Cuts off the chart's hidden table, which would otherwise make the page longer. */}
      <section className="relative overflow-hidden">
        <h2 className="mb-2 text-headline">{t("perDay")}</h2>
        <HourBarChart
          bars={dayBars}
          title={t("perDay")}
          hourHeading={t("dayHeading")}
          valueHeading={t("consumptionHeading")}
        />
        {isIncomplete && (
          <p className="mt-1 text-footnote text-muted-foreground">
            {t("incompleteNote")}
          </p>
        )}
      </section>
      <section>
        <h2 className="mb-2 text-headline">{t("hoursPerDay")}</h2>
        <UsageDayList days={dayItems} />
        <p className="mt-2 text-footnote text-muted-foreground">
          {t("delayNote")}
        </p>
      </section>
    </div>
  );
}

/** Also shown when there is no data: one of the other meters may have some. */
function SeveralMetersNote({ meterCount }: { meterCount: number }) {
  const t = useTranslations("usage");
  if (meterCount <= 1) return null;

  return (
    <p className="text-subheadline text-muted-foreground">
      {t("severalMeters", { count: meterCount })}
    </p>
  );
}

// #endregion

// #region Helpers

function toDayBar(
  day: ConsumptionDay,
  format: ConsumptionFormat,
  t: UsageTranslations,
): HourBar {
  return {
    key: day.start.toISOString(),
    label: format.weekday(day.start),
    rangeLabel: format.day(day.start),
    value: day.totalKwh ?? null,
    valueLabel: dayValueLabel(day, format, t),
    muted: day.missingHourCount > 0,
  };
}

/** "24,0 kWh", "21,0 kWh (Mangler 3 timer)" or "Mangler". */
function dayValueLabel(
  day: ConsumptionDay,
  format: ConsumptionFormat,
  t: UsageTranslations,
): string {
  if (day.totalKwh === undefined) return t("missing");

  const total = format.totalKwh(day.totalKwh);
  if (day.missingHourCount === 0) return total;
  return `${total} (${t("missingHours", { count: day.missingHourCount })})`;
}

/** Only finished texts and numbers: the list is a Client Component, so this reaches the browser. */
function toDayItem(
  day: ConsumptionDay,
  format: ConsumptionFormat,
  t: UsageTranslations,
): UsageDayItem {
  const { totalKwh } = day;
  const hasData = totalKwh !== undefined;
  const isPartlyMissing = hasData && day.missingHourCount > 0;

  return {
    key: day.start.toISOString(),
    title: format.day(day.start),
    totalLabel: hasData ? format.totalKwh(totalKwh) : t("missing"),
    missingLabel: isPartlyMissing
      ? t("missingHours", { count: day.missingHourCount })
      : undefined,
    hourBars: hasData
      ? day.hours.map((hour) => toHourBar(hour, format, t))
      : [],
  };
}

function toHourBar(
  hour: ConsumptionHour,
  format: ConsumptionFormat,
  t: UsageTranslations,
): HourBar {
  const { start, consumptionKwh } = hour;
  return {
    key: start.toISOString(),
    label: format.hour(start),
    rangeLabel: format.hourRange(start),
    value: consumptionKwh ?? null,
    valueLabel:
      consumptionKwh === undefined
        ? t("missing")
        : format.hourKwh(consumptionKwh),
  };
}

// #endregion
